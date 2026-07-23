// Phase-1 post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam step 8). Self-contained: postValidatePhase1 and its sole helper
// validateSupportingContextArtifacts have no dependency on the coverage-ledger/
// spine-mapping cluster (step 7) or any other postValidatePhaseN function.
import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { evaluateEvidenceCompleteness, evaluateSourceArtifactCompleteness } from '../context/contextEvidenceCompletenessContract.mjs'
import { evaluateSpawnPolicy } from '../context/contextSpawnPolicyContract.mjs'
import { normalizeIssueKeys, normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { reconcileEvidenceStateFromArtifact } from '../risk/evidenceStateArtifactIO.mjs'

async function validateSupportingContextArtifacts(task, runDir) {
  const failures = []
  const executionLog = []
  const featureId = task.feature_id
  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys)
  if (supportKeys.length === 0) return { failures, executionLog, generated: false }

  const requiredArtifacts = [
    join(runDir, 'context', `supporting_issue_relation_map_${featureId}.md`),
    join(runDir, 'context', `supporting_issue_summary_${featureId}.md`),
    ...supportKeys.map((issueKey) => join(runDir, 'context', `supporting_issue_summary_${issueKey}_${featureId}.md`)),
  ]
  for (const artifactPath of requiredArtifacts) {
    if (!(await fileExists(artifactPath))) {
      failures.push(`Missing required supporting context artifact: ${artifactPath}`)
    }
  }
  const contextFiles = await readdir(join(runDir, 'context')).catch(() => [])
  const defectArtifacts = contextFiles.filter((name) => name.toLowerCase().includes('defect_analysis'))
  if (defectArtifacts.length > 0) {
    failures.push(`Supporting issues must not produce defect-analysis artifacts: ${defectArtifacts.join(', ')}`)
  }
  if (failures.length === 0) {
    executionLog.push({
      phase: 'phase1',
      requirement_family: 'supporting_context',
      status: 'satisfied',
      artifacts: requiredArtifacts.map((artifactPath) => artifactPath.replace(`${runDir}/`, '')),
    })
  }
  return { failures, executionLog, generated: failures.length === 0 }
}

// Fix round 1, Finding 2: reconcile evidence_state_<KEY>.json from Phase 0's
// tool/auth-reachability guess to the real classification, for every requested source
// family whose artifact contract carries the Evidence-Status marker (github today —
// reconcileEvidenceStateFromArtifact no-ops for families without one). Best-effort: a
// reconciliation failure must never turn a real PHASE_1_COMPLETE into a phase-1 halt.
async function reconcileEvidenceStateArtifacts(runDir, featureId, requestedSourceFamilies) {
  for (const sourceFamily of requestedSourceFamilies) {
    try {
      await reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily })
    } catch (err) {
      console.warn(`[phase1] evidence-state reconciliation skipped for ${sourceFamily}: ${err?.message || err}`)
    }
  }
}

export async function postValidatePhase1(state) {
  const requestedSourceFamilies = normalizeRequestedSourceFamilies(state.task.requested_source_families)
  const spawnHistory = Array.isArray(state.run.spawn_history) ? state.run.spawn_history : []
  const runDir = dirname(state.taskPath)
  const contextArtifactPaths = (await readdir(join(runDir, 'context')).catch(() => []))
    .map((name) => `context/${name}`)
  const spawnPolicy = evaluateSpawnPolicy({ requestedSourceFamilies, spawnHistory })
  const completeness = evaluateEvidenceCompleteness({
    requestedSourceFamilies,
    spawnHistory,
    hasSupportingArtifacts: Boolean(state.run.has_supporting_artifacts),
    contextArtifactPaths,
  })
  const supportingContext = await validateSupportingContextArtifacts(state.task, runDir)

  const failures = [...spawnPolicy.failures, ...completeness.failures, ...supportingContext.failures]
  if (failures.length > 0) {
    const families = new Set()
    requestedSourceFamilies.forEach((sourceFamily) => {
      const entries = spawnHistory.filter((entry) => normalizeRequestedSourceFamilies([entry.source_family || entry.sourceFamily]).includes(sourceFamily))
      if (entries.length !== 1) {
        families.add(sourceFamily)
        return
      }
      const artifactCheck = evaluateSourceArtifactCompleteness({
        sourceFamily,
        artifactPaths: entries[0].artifact_paths || entries[0].artifactPaths || [],
      })
      if (!artifactCheck.ok) {
        families.add(sourceFamily)
      }
    })

    families.forEach((family) => console.error(`REMEDIATION_REQUIRED: ${family}`))
    const error = new Error(failures.join('; '))
    error.code = 2
    throw error
  }

  await reconcileEvidenceStateArtifacts(runDir, state.task.feature_id, requestedSourceFamilies)

  state.task.current_phase = 'phase_1_evidence_gathering'
  state.task.overall_status = 'in_progress'
  state.run.data_fetched_at = new Date().toISOString()
  state.run.supporting_context_generated_at = supportingContext.generated ? new Date().toISOString() : state.run.supporting_context_generated_at
  await updateRequestFulfillmentForPhase(state, 'phase1', supportingContext.executionLog)
  await saveState(state)
  console.log('PHASE_1_COMPLETE')
}
