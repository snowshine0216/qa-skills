// Phase-1 post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam step 8). Self-contained: postValidatePhase1 and its sole helper
// validateSupportingContextArtifacts have no dependency on the coverage-ledger/
// spine-mapping cluster (step 7) or any other postValidatePhaseN function.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { validateTraceabilityChangeIdCells, validateTraceabilityTableContract } from '../context/traceabilityRowContract.mjs'
import { validateTraceabilityChangeStates, validateTraceabilityRowDistinctness } from '../context/traceabilityChangeState.mjs'
import { evaluateEvidenceCompleteness, evaluateSourceArtifactCompleteness } from '../context/contextEvidenceCompletenessContract.mjs'
import { evaluateSpawnPolicy } from '../context/contextSpawnPolicyContract.mjs'
import { normalizeIssueKeys, normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { reconcileEvidenceStateFromArtifact } from '../risk/evidenceStateArtifactIO.mjs'
import { rawDiffDirName, reconcileRawDiffIndex, recordRawDiffArtifacts } from '../evidence/rawDiffLedger.mjs'
import { recordStep } from '../trace/stepTrace.mjs'
import { validateSpineSourceCandidateArtifacts } from '../spineEvidence/candidateArtifacts.mjs'

export const RAW_DIFF_STEP = 'github_raw_diff_capture'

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

// BCIN-8194 backtest fix 1: a `change_id` cell naming more than one change
// (the run's literal `PR-16224 + PR-16279`) leaves EVERY id in it unresolvable
// against the frozen evidence inventory — and the run only notices three phases
// later, at the phase-5a fixture-feasibility gate, which names the spine value
// rather than the row that broke it. Checked HERE, at the artifact's own write
// boundary, where the cause is still visible. Absent artifact -> silent: a run
// that never requested github evidence has nothing to validate.
//
// Pre-landing review (P0): a PRESENT-but-unreadable artifact fails CLOSED.
// fileExists is access(F_OK), so it answers "is there a name here", not "can I
// read it" — EACCES, EISDIR, or a delete racing between the two calls would
// otherwise degrade to '' and report zero failures. That would reproduce the
// very defect this gate exists to kill: readArtifactContents in
// fixtureFeasibilityGate.mjs degrades the SAME unreadable artifact to an empty
// change-id set, so every spine citation goes unresolvable and the run dies
// three phases downstream naming the spine value rather than the artifact.
async function validateGithubTraceabilityRows(runDir, featureId) {
  const traceabilityPath = join(runDir, 'context', `github_traceability_${featureId}.md`)
  if (!(await fileExists(traceabilityPath))) return []
  let text
  try {
    text = await readFile(traceabilityPath, 'utf8')
  } catch (err) {
    return [`GitHub traceability artifact ${traceabilityPath} exists but could not be read (${err.code || err.message}) — refusing to report it clean, because an unreadable artifact resolves to zero change ids downstream and the failure would resurface phases later against whatever cited them.`]
  }
  return [
    ...validateTraceabilityTableContract(text).failures,
    ...validateTraceabilityChangeIdCells(text).failures,
    ...validateTraceabilityChangeStates(text).failures,
    ...validateTraceabilityRowDistinctness(text).failures,
  ]
}

// Stage 3 step 5: the captured patches become ledger rows, and the index is
// reconciled against the traceability table it claims to map.
//
// Non-blocking on purpose. The reconciliation is a statement about evidence
// REACH — "you can get from this change to its hunks" — not about whether the
// run may proceed, and a run that gathered good evidence must not be halted
// because one index row drifted. It is recorded as a `failed` STEP, which since
// Stage 2 counts toward `errors_recorded` and colours the phase card, so a
// broken map is visible without being fatal.
async function recordRawDiffEvidence(runDir, featureId) {
  try {
    const dir = join(runDir, 'context', rawDiffDirName(featureId))
    const names = await readdir(dir).catch(() => [])
    const recorded = await recordRawDiffArtifacts({ runDir, featureId })
    const read = async (path) => readFile(path, 'utf8').catch(() => '')
    const outcome = reconcileRawDiffIndex({
      traceabilityText: await read(join(runDir, 'context', `github_traceability_${featureId}.md`)),
      indexText: await read(join(dir, 'index.md')),
      patchNames: names,
    })
    await recordStep(runDir, {
      phaseId: 'phase1',
      name: RAW_DIFF_STEP,
      status: outcome.failures.length === 0 ? 'ok' : 'failed',
      reason: outcome.failures.length === 0
        ? `${recorded.length} patch file(s) recorded; every traceability change id maps to a patch on disk`
        : outcome.failures.join('; '),
    })
  } catch (error) {
    console.warn(`[phase1] raw-diff evidence step skipped: ${error?.message || error}`)
  }
}

// Which families the operator has to act on, printed one per line before the
// throw. Unchanged behaviour; extracted only to keep postValidatePhase1 under
// the function-size ratchet after the raw-diff step joined it.
function throwWithRemediation(failures, requestedSourceFamilies, spawnHistory) {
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
    if (!artifactCheck.ok) families.add(sourceFamily)
  })

  families.forEach((family) => console.error(`REMEDIATION_REQUIRED: ${family}`))
  const error = new Error(failures.join('; '))
  error.code = 2
  throw error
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
  const traceabilityFailures = await validateGithubTraceabilityRows(runDir, state.task.feature_id)
  const spineCandidateFailures = await validateSpineSourceCandidateArtifacts(runDir, requestedSourceFamilies)

  const failures = [...spawnPolicy.failures, ...completeness.failures, ...supportingContext.failures, ...traceabilityFailures, ...spineCandidateFailures]
  if (failures.length > 0) throwWithRemediation(failures, requestedSourceFamilies, spawnHistory)

  await reconcileEvidenceStateArtifacts(runDir, state.task.feature_id, requestedSourceFamilies)
  if (requestedSourceFamilies.includes('github')) {
    await recordRawDiffEvidence(runDir, state.task.feature_id)
  }

  state.task.current_phase = 'phase_1_evidence_gathering'
  state.task.overall_status = 'in_progress'
  state.run.data_fetched_at = new Date().toISOString()
  state.run.supporting_context_generated_at = supportingContext.generated ? new Date().toISOString() : state.run.supporting_context_generated_at
  await updateRequestFulfillmentForPhase(state, 'phase1', supportingContext.executionLog)
  await saveState(state)
  console.log('PHASE_1_COMPLETE')
}
