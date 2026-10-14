// The --refine commit/archive transaction (spec §5, tail of step 4 through
// step 6): from here on the round WRITES. Moved out of refine.mjs (batch-7,
// step 8) and split into named sub-steps (pure structural extraction — the
// SEQUENCE and every write/rename/log call is byte-identical) so the
// top-level orchestrator stays under the 50-line limit:
//   buildCommitPlanText     figma-header re-render (conditional) + the
//                            pending-review notice (always) -> final text
//   archiveRoundArtifacts    rename dispositions (unconditional) + spine
//                            resolution (conditional on fileExists)
//   commitPlanAndSidecars    execution-contract prepare + always-on
//                            automation-requirements prepare, then plan
//                            commit, then both sidecars
//   commitRefinedRound       top orchestrator: ts -> figma-pending-clear
//                            derivation -> commit text -> commitPlanAndSidecars
//                            -> archive -> state save -> xmindmark -> manifest
//                            rewrite -> REFINE_APPLIED log
//
// Invariants preserved exactly across the split (all mechanically re-verified
// by the differential harness + the unchanged subprocess suites):
//   - Archive ordering: plan commit (write-temp/copy-archive/atomic-rename)
//     BEFORE dispositions rename BEFORE spine-resolution rename BEFORE
//     state save BEFORE xmindmark write BEFORE the final manifest rewrite.
//   - figma-pending clears ONLY on observed capture arrival (ADR-0016/G4,
//     lib/refine/figmaPendingClear.mjs) — never unconditionally.
//   - The header re-render only fires when willClearFigmaPending is true;
//     the pending-review notice re-derivation ALWAYS fires, on whichever
//     text (re-rendered or not) is about to be committed.
//   - The manifest rewritten at the end is a FRESH read (buildRefineEvidenceManifest
//     called again here, never the pre-spine-resolve snapshot), because
//     resolveRefineSpine may have overwritten coverage_spine.json in place.
import { writeFile, rename, copyFile, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJson, fileExists, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { applyCapabilityPendingReviewNotice } from '../capability/capabilityPendingReviewNotice.mjs'
import { deriveFigmaPendingClear } from './figmaPendingClear.mjs'
import { withPendingReviewMirrored } from './prepareRefineCapabilityEvidence.mjs'
import { commitRefinedPlan } from './commitRefinedPlan.mjs'
import { SPINE_RESOLUTION_FILENAME } from './resolveRefineSpine.mjs'
import { recordRelocation } from '../trace/relocationTrace.mjs'
import { writeExecutionContractSidecar } from '../execution/executionContractEmission.mjs'
import {
  prepareAutomationRequirements,
  writeAutomationRequirementsSidecar,
} from '../automationRequirements/emission.mjs'
import {
  assertPublicationClosure,
  writeClarificationClosure,
} from '../clarification/publication.mjs'
import { assertRefinePublicationReady } from './refinePublicationPreflight.mjs'
import { withPublishedPlan } from '../final/publishedPlanRecord.mjs'
import { completeRefineAuthorityTransaction, rollbackRefineAuthorityTransaction } from './refineAuthorityTransaction.mjs'

// I/O: figma-header re-render (conditional on willClearFigmaPending) + the
// pending-review notice re-derivation (always) — the two things that can
// change the plan TEXT between applyRefine's output and what actually gets
// committed. Follow-up (project_oracle_recall_refine_gate_autodev §8): the
// PROVISIONAL banner and the suppressed UX/Figma row are both pure functions
// of the figma-pending marker in buildFinalPlanHeader (finalPlanHeader.mjs) —
// clearing the marker without re-rendering the already-committed header would
// leave qa_plan_final.md contradicting the marker state. Re-render BEFORE
// commitRefinedPlan writes `plan` to disk, using the SAME jiraBaseUrl/
// jiraIssueArtifactBody inputs runPhase7 used to build the original header, so
// the reconstructed old header matches it as an exact prefix.
// reRenderClearedFigmaHeader no-ops (replaced:false) when it doesn't match
// (e.g. an operator hand-edited the header) rather than corrupting it.
// Dynamic import mirrors refine.mjs's own established idiom for lazy
// cross-module reuse.
async function buildCommitPlanText({ runDir, featureId, plan, willClearFigmaPending, taskWithMarker, taskAfterClear, run, pendingReview }) {
  let plannedCommit = plan
  if (willClearFigmaPending) {
    const { reRenderClearedFigmaHeader } = await import('../final/finalPlanHeader.mjs')
    const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
    const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
      ? await readFile(jiraIssueArtifactPath, 'utf8')
      : ''
    const rerendered = reRenderClearedFigmaHeader({
      plan: plannedCommit, featureId, taskWithMarker, taskCleared: taskAfterClear, run,
      jiraBaseUrl: process.env.JIRA_BASE_URL, jiraIssueArtifactBody,
    })
    plannedCommit = rerendered.plan
  }
  // Item 5.5: re-derive the pending-review notice deterministically on the
  // commit-bound text — this is a persisted-plan write boundary like every
  // phase post-validator, so a hand-edit or the diff-agent's own output
  // dropping the row must never silently ship a plan missing it.
  return applyCapabilityPendingReviewNotice(plannedCommit, pendingReview, featureId)
}

// I/O: archive (never delete) the resolved dispositions alongside the
// pre-refine plan — otherwise the NEXT refine's loadExistingDispositionsOrThrow
// would find this already-applied file and skip dispatching on genuinely new
// evidence. dispositionsPath is archived AFTER the plan commit (not before):
// archiving it first and then dying before the plan write used to compound the
// ENOENT window with an already-consumed dispositions file on retry; now a
// kill in that same gap just leaves dispositionsPath present for the next
// invocation to re-consume. The spine-resolution output is archived for the
// SAME reason (never delete; a retry must not re-dispatch against evidence
// already consumed this round) — conditional on fileExists because a round
// with a degraded/never-refreshed spine leaves no such file at all.
async function archiveRoundArtifacts({ runDir, ts, dispositionsPath }) {
  const relocations = []
  const dispositionsArchive = join(runDir, `refine_dispositions_pre-refine_${ts}.json`)
  await rename(dispositionsPath, dispositionsArchive)
  relocations.push([dispositionsPath, dispositionsArchive])
  const spineResolutionPath = join(runDir, SPINE_RESOLUTION_FILENAME)
  if (await fileExists(spineResolutionPath)) {
    const spineArchive = join(runDir, `refine_spine_resolution_pre-refine_${ts}.json`)
    await rename(spineResolutionPath, spineArchive)
    relocations.push([spineResolutionPath, spineArchive])
  }
  return relocations
}

async function writeCommitCandidate(runDir, plan) {
  const candidatePath = join(runDir, '.staging', 'refine', 'qa_plan_candidate.md')
  const existing = await readFile(candidatePath, 'utf8').catch(() => null)
  if (existing !== plan) await writeFileAtomic(candidatePath, plan)
  return candidatePath
}

async function prepareCommitContract({
  prepareExecutionContractFn, runDir, featureId, plannedCommit, state,
  clarification_sha256, coverings,
}) {
  if (!prepareExecutionContractFn) return { candidatePath: null, executionContract: null }
  const candidatePath = await writeCommitCandidate(runDir, plannedCommit)
  const executionContract = await prepareExecutionContractFn({
    featureId, runDir, planText: plannedCommit, sourcePath: candidatePath, task: state.task,
    clarification_sha256, coverings,
  })
  return { candidatePath, executionContract }
}

async function commitPlanAndSidecars({
  runDir, featureId, finalPath, plannedCommit, ts, state,
  prepareExecutionContractFn, writeExecutionContractSidecarFn, writeAutomationRequirementsSidecarFn,
}) {
  const assertion = await assertPublicationClosure({
    featureId, planText: plannedCommit, runDir, task: state.task,
  })
  const { candidatePath, executionContract } = await prepareCommitContract({
    prepareExecutionContractFn, runDir, featureId, plannedCommit, state,
    clarification_sha256: assertion.clarification_sha256, coverings: assertion.coverings,
  })
  const automationRequirements = prepareAutomationRequirements({
    featureId, planText: plannedCommit,
    clarification_sha256: assertion.clarification_sha256, coverings: assertion.coverings,
  })
  await commitRefinedPlan({
    finalPath,
    archivePath: join(runDir, `qa_plan_final_pre-refine_${ts}.md`),
    tempPath: join(runDir, `qa_plan_final_${ts}.tmp`),
    plan: plannedCommit,
    fsOps: { writeFile, copyFile, rename },
  })
  await completeRefineAuthorityTransaction(runDir)
  if (executionContract) await writeExecutionContractSidecarFn(runDir, executionContract)
  await writeAutomationRequirementsSidecarFn(runDir, automationRequirements)
  await writeClarificationClosure(runDir, assertion.closure)
  if (candidatePath) await unlink(candidatePath).catch(() => undefined)
}

// Edge (I/O): the --refine commit/archive transaction. `ts` is computed once
// here and reused for every archive this round (plan, dispositions,
// xmindmark/xmind).
export async function commitRefinedRound({
  runDir, featureId, finalPath, dispositionsPath, plan, auditSidecar, state,
  captureArrived, pendingReview, lifecycleHashes, manifestPath,
  spineTransaction = null,
  buildRefineEvidenceManifest, writeXmindmarkCompanion, recordRelocationFn = recordRelocation,
  prepareExecutionContractFn = null, writeExecutionContractSidecarFn = writeExecutionContractSidecar,
  writeAutomationRequirementsSidecarFn = writeAutomationRequirementsSidecar,
}) {
  try {
    const ts = nowCompactTimestamp()
    const { willClearFigmaPending, taskWithMarker, taskAfterClear } = deriveFigmaPendingClear(state.task, captureArrived)
    const plannedCommit = await buildCommitPlanText({
      runDir, featureId, plan, willClearFigmaPending, taskWithMarker, taskAfterClear, run: state.run, pendingReview,
    })
    await assertRefinePublicationReady({ runDir, plannedCommit, task: state.task, spineTransaction })
    await commitPlanAndSidecars({
      runDir, featureId, finalPath, plannedCommit, ts, state,
      prepareExecutionContractFn, writeExecutionContractSidecarFn, writeAutomationRequirementsSidecarFn,
    })
    const relocations = await archiveRoundArtifacts({ runDir, ts, dispositionsPath })
    for (const [from, to] of relocations) await recordRelocationFn(runDir, 'refine', from, to)
    state.task = withPublishedPlan(withPendingReviewMirrored(taskAfterClear, pendingReview), finalPath, plannedCommit, new Date(), { platformGrace: !state.task.published_plan?.sha256 })
    await saveState(state)
    await writeXmindmarkCompanion(join(runDir, 'qa_plan_final.xmindmark'), finalPath,
      join(runDir, 'context', `finalization_record_${featureId}.md`), ts, runDir)
    await writeJson(manifestPath, await buildRefineEvidenceManifest(runDir, lifecycleHashes))
    console.log(`REFINE_APPLIED: ${featureId} — ${auditSidecar.removed.length} scenario(s) merged/superseded, qa_plan_final.md updated`)
  } catch (error) {
    await rollbackRefineAuthorityTransaction(runDir)
    throw error
  }
}
