// Batch-8 extraction from runPhase.mjs (phase7Finalization.mjs, split further):
// the promote-and-write half of runPhase7 — assembles the final plan content
// (deterministic header + H1-stripped body), evaluates the Task-6 execution
// contract refusal rules BEFORE any disk mutation, writes qa_plan_final.md,
// emits the qa_execution_contract.json sidecar atomically beside it, then the
// finalization record + summary + objects manifest + XMindMark companion.
import { readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { findLatestPhaseDraftPath, normalizeDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { buildFinalizationLineage } from '../workflowState/requestFulfillmentTracking.mjs'
import { applyCapabilityPendingReviewNotice } from '../capability/capabilityPendingReviewNotice.mjs'
import { applyResidualCheckpointNotice } from '../stall/phase5bResiduals.mjs'
import { prepareExecutionContract, writeExecutionContractSidecar } from '../execution/executionContractEmission.mjs'
import {
  prepareAutomationRequirements,
  writeAutomationRequirementsSidecar,
} from '../automationRequirements/emission.mjs'
import {
  assertPublicationClosure,
  writeClarificationClosure,
} from '../clarification/publication.mjs'
import { generateFinalPlanSummaryFromRunDir } from './finalPlanSummary.mjs'
import { writeXmindmarkCompanion } from './xmindmarkCompanion.mjs'
import { stripV5DraftPreamble } from './stripV5DraftPreamble.mjs'
import { assertCurrentPlanSpineCoverage } from '../spineEvidence/planSpineCoverageIo.mjs'
import { assertScenarioActionQuality } from './assertScenarioActionQuality.mjs'
import { assertPlanTree } from '../layeringContracts/planTreeCheck.mjs'
import { assertOutlineLock } from '../outline/outlineLock.mjs'
import { withPublishedPlan } from './publishedPlanRecord.mjs'
import { buildCanonicalCompletenessContext } from '../postValidate/featureClassificationContext.mjs'

// I/O: resolve the source draft to promote at phase 7. Newest-phase-first scan.
// phase4_5 (XF audit) sits between phase5a and phase4b in the pipeline, so it
// is scanned ahead of phase4b — otherwise a lost task.json would silently
// promote the pre-XF phase4b draft (Defect C).
export async function selectPromotionSource(runDir, task = null) {
  const taskDraftPath = normalizeDraftPath(runDir, task?.latest_draft_path)
  if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath

  const phases = ['phase6', 'phase5b', 'phase5a', 'phase4_5', 'phase4b', 'phase4a']
  for (const phaseId of phases) {
    const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, phaseId)
    if (latestPhaseDraft) return latestPhaseDraft
  }

  const legacyCandidates = ['qa_plan_v3.md', 'qa_plan_v2.md', 'qa_plan_v1.md']
    .map((name) => join(runDir, 'drafts', name))
  for (const candidate of legacyCandidates) {
    if (await fileExists(candidate)) return candidate
  }
  throw new Error('No draft artifact available for promotion.')
}

// Assembles the exact final-plan bytes: deterministic header + H1-stripped,
// notice-applied body. Pure of writes — promoteAndWriteFinalPlan needs the
// bytes BEFORE any disk mutation so the Task-6 refusal rules (and the
// sidecar's plan_sha256) see exactly what will land on disk.
async function assembleFinalPlanContent({ featureId, runDir, state, pendingReview, sourcePath }) {
  if (!state.run.plan_generated_at) state.run.plan_generated_at = new Date().toISOString()
  const { buildFinalPlanHeader } = await import('./finalPlanHeader.mjs')
  const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
  const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
    ? await readFile(jiraIssueArtifactPath, 'utf8')
    : ''
  const header = buildFinalPlanHeader({
    featureId,
    task: state.task,
    run: state.run,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
    jiraIssueArtifactBody,
  })
  const sourceBody = await readFile(sourcePath, 'utf8')
  // Strip the LLM-generated leading H1 if present so the deterministic header is canonical.
  const bodyWithoutLeadingH1 = sourceBody.replace(/^#\s+[^\n]*\n+/, '')
  const bodyWithoutV5Preamble = stripV5DraftPreamble(bodyWithoutLeadingH1)
  // Item 5.5: finalization is a persisted-plan write boundary like every
  // phase post-validator — re-derive the notice deterministically rather
  // than trusting it survived every prior phase untouched.
  const withResiduals = applyResidualCheckpointNotice(bodyWithoutV5Preamble, state.task.phase5b_residual_checkpoints)
  return header + applyCapabilityPendingReviewNotice(withResiduals, pendingReview, featureId)
}

// Promotes the source draft to qa_plan_final.md with the deterministic header,
// then emits qa_execution_contract.json (when the run is not simplified/legacy)
// and always emits qa_automation_requirements.json from the exact final-plan
// bytes. Task 6 plus the automation-requirements gate run BEFORE the
// archive/write, so a refused promotion writes neither qa_plan_final.md nor
// either sidecar. That said, `resolveObjectsManifest` (called from
// prepareExecutionContract, below) can already have written objects_to_create.json
// to disk before schema validation gets a chance to refuse — a refusal leaves
// the plan and sidecars untouched, but NOT necessarily the whole run dir.
// Legacy runs (no risk_vectors[]) skip the execution-contract sidecar entirely.
// Finding 1(a): the fixture manifest the contract builder needs is resolved
// against `sourcePath` (the pre-promotion draft, already on disk) HERE, before
// any write, so the primary first-run path binds real fixtures instead of
// shipping fixture:null (objects_to_create.json didn't exist yet). `classifyFn`
// is test injection only — production always uses the real qa-dep-classifier
// dispatch.
export async function promoteAndWriteFinalPlan({ featureId, runDir, state, pendingReview, classifyFn }) {
  const sourcePath = await selectPromotionSource(runDir, state.task)
  const finalPath = join(runDir, 'qa_plan_final.md')
  const finalContent = await assembleFinalPlanContent({ featureId, runDir, state, pendingReview, sourcePath })
  assertScenarioActionQuality(finalContent)
  if (state.task.spine_coverage_contract_version === 1) {
    await assertCurrentPlanSpineCoverage({ runDir, planPath: sourcePath, planText: finalContent })
  }
  const assertion = await assertPublicationClosure({
    featureId, planText: finalContent, runDir, task: state.task,
  })
  const executionContract = await prepareExecutionContract({
    featureId, runDir, planText: finalContent, sourcePath, classifyFn, task: state.task,
    clarification_sha256: assertion.clarification_sha256, coverings: assertion.coverings,
  })
  const automationRequirements = prepareAutomationRequirements({
    featureId, planText: finalContent,
    clarification_sha256: assertion.clarification_sha256, coverings: assertion.coverings,
  })

  // ADR 0037 / #957: both generators — a plan whose layer tree fails is never published.
  // #964: when the run has an approved outline, the published tree must equal it.
  assertPlanTree(finalContent, { optionalLayers: buildCanonicalCompletenessContext(state.task).skipLayers })
  await assertOutlineLock({ runDir, task: state.task, content: finalContent, phaseId: 'phase7', detail: 'Phase 7 refuses to publish.' })

  const archiveTimestamp = nowCompactTimestamp()
  if (await fileExists(finalPath)) {
    const archiveName = `qa_plan_final_${archiveTimestamp}.md`
    await rename(finalPath, join(runDir, archiveName))
  }
  await writeFile(finalPath, finalContent, 'utf8')
  // #966: record the published hash; the caller saves state right after.
  state.task = withPublishedPlan(state.task, finalPath, finalContent)

  if (executionContract) {
    const sidecarPath = await writeExecutionContractSidecar(runDir, executionContract)
    console.log(`PHASE_7_COMPLETE_EXECUTION_CONTRACT: ${sidecarPath}`)
  }
  await writeAutomationRequirementsSidecar(runDir, automationRequirements)
  await writeClarificationClosure(runDir, assertion.closure)

  return { sourcePath, finalPath, archiveTimestamp }
}

// Finalize provenance and `latest` move only after wiki is terminal. A pending
// compile must not look finished to --resume or to publish.sh.
export async function completePhase7Finalization({ runDir, state }) {
  if (!state.run.finalized_at) {
    state.run.finalized_at = new Date().toISOString()
    const { resolveMainRepoRoot } = await import('../../../../../lib/run-trace/paths.mjs')
    const { stampFinalizeProvenance, pointLatestAtRun } = await import('../../../../../lib/run-trace/stampProvenance.mjs')
    stampFinalizeProvenance(state.run, { mainRoot: resolveMainRepoRoot() })
    const pointed = pointLatestAtRun(runDir)
    if (pointed) console.log(`PHASE_7_LATEST_POINTER: ${pointed.feature}/latest -> ${pointed.runId}`)
  }
  state.task.overall_status = 'completed'
}

// Writes the finalization record, the final plan summary, the objects manifest,
// and the XMindMark companion. Split out of runPhase7 (batch-8) purely to
// bring it under the 50-line function limit.
export async function writeFinalizationCompanions({ featureId, runDir, pendingReview, sourcePath, finalPath, archiveTimestamp }) {
  const lineage = await buildFinalizationLineage(featureId, runDir)
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeFile(
    finalizationRecordPath,
    `# Finalization Record\n\n- Source: ${sourcePath}\n- Promoted at: ${new Date().toISOString()}\n\n## Supporting Context Lineage\n${lineage.supporting}\n\n## Deep Research Lineage\n${lineage.research}\n`,
    'utf8'
  )

  await generateFinalPlanSummaryFromRunDir(featureId, runDir, pendingReview)

  // Emit objects_to_create.json companion manifest.
  //
  // BCIN-8194 backtest fix 3: `baselinePath` is the phase's own INPUT draft, not
  // `finalPath`. The manifest's freshness is judged against it because
  // promoteAndWriteFinalPlan just rewrote qa_plan_final.md on THIS pass (and
  // normalizeManifestFile rewrote the manifest just before that) — comparing
  // against the output made the manifest stale by construction, so it was deleted
  // and the classifier re-dispatched on every pass. `sourcePath` is not written by
  // this pass and carries the plan content the manifest was derived from.
  const { emitObjectsManifest } = await import('../objectsManifestEmitter.mjs')
  const objectsPath = join(runDir, 'objects_to_create.json')
  const objResult = await emitObjectsManifest({ planPath: finalPath, outputPath: objectsPath, featureId, baselinePath: sourcePath })
  if (objResult.written) {
    console.log(`PHASE_7_COMPLETE_OBJECTS: ${objectsPath}`)
  } else {
    console.log(`[objects] skipped: ${objResult.reason}`)
  }

  // XMindMark companion artifact — see
  // docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md.
  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  const xmindmarkWritten = await writeXmindmarkCompanion(
    xmindmarkPath,
    finalPath,
    finalizationRecordPath,
    archiveTimestamp,
    runDir
  )

  return { xmindmarkWritten, xmindmarkPath }
}
