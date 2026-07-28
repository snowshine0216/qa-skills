// skills/qa-browser-test/scripts/lib/progress-tracking/legacyProgressProjection.mjs
// Extracted from pipeline/executionStage.mjs's runExecution consume loop (the
// 2026-07-28 runExecution decomposition follow-up). Owns the two LEGACY
// progress-artifact writes that loop performed per consumed unit — the
// pre-structured append-log update and the v1 in-place Markdown rewrite. Both
// are v1/pre-structured concerns: a coverage-contract v2 run reconciles
// structured progress once, from result.json ground truth, before the loop
// runs (progressReconciler.mjs), so neither write applies to it.
import { fileExists } from '../../../../../lib/json-io.mjs'
import { updateProgressFile } from './progressTracker.mjs'
import { readProgress, writeLegacyProgress } from './progressRepository.mjs'
import {
  updateScenarioStepBoxes, updateScenarioStatus as updateProgressStatus,
  updateStatusSummary, UNIT_STATUS_LABEL,
} from './progressMdWriter.mjs'
import { resultComponentReason, statusText } from './progressGroundTruth.mjs'

// Pure: the Status Summary tally the v1 Markdown header carries. Every status
// that is not one of the three terminal buckets counts as pending — including
// 'error', 'degraded' and 'in_progress', which the v1 header has no column for.
export function tallyScenarioStatuses(scenarios) {
  return scenarios.reduce((acc, s) => {
    const bucket = ['pass', 'fail', 'blocked'].includes(s.status) ? s.status : 'pending'
    return { ...acc, [bucket]: acc[bucket] + 1 }
  }, { pass: 0, fail: 0, blocked: 0, pending: 0 })
}

// I/O: rewrite the v1 monolithic test_progress.md in place for one just-consumed
// unit — status line, step checkboxes, and the recomputed Status Summary. The
// summary is recomputed from the LIVE task scenarios (post-update), not from the
// document, so it can never drift from task.json.
async function rewriteLegacyProgressMarkdown({ runDir, scenarios, scenario, result, resolvedStatus }) {
  const { assembledText: progressMd } = await readProgress(runDir)
  const statusUpdated = updateProgressStatus(
    progressMd, scenario.id,
    statusText(UNIT_STATUS_LABEL[resolvedStatus], resultComponentReason(result)),
  )
  const ticked = updateScenarioStepBoxes(statusUpdated, scenario.id, {
    status: resolvedStatus,
    stepsTotal: result.steps_total ?? scenario.steps_total ?? 0,
    stepsPass: result.steps_pass ?? 0,
  })
  const counts = tallyScenarioStatuses(scenarios)
  await writeLegacyProgress(runDir, updateStatusSummary(ticked, {
    total: scenarios.length,
    completed: counts.pass,
    failed: counts.fail,
    blocked: counts.blocked,
    pending: counts.pending,
  }))
}

/**
 * I/O: project one consumed unit's result onto the run's LEGACY progress
 * artifact, if it has one. No-op when `progressPath` is absent (a canonical
 * sharded store resolves no legacy path at all) or the file does not exist.
 *
 * Two independent writes, matching the consume loop this was extracted from:
 *  - the generic pre-structured append-log update, skipped once the document
 *    has a `## Scenarios` section (`hasStructuredScenarios`);
 *  - the v1 in-place Markdown rewrite, skipped for any v2 run (`coverageManifest`).
 *
 * `fileExists` is resolved ONCE here; the loop used to stat the same path twice
 * per unit, and nothing between the two checks can create or remove it.
 */
export async function projectLegacyProgress({
  runDir, scenarios, progressPath, scenario, result, resolvedStatus,
  hasStructuredScenarios, coverageManifest,
}) {
  if (!progressPath || !(await fileExists(progressPath))) return

  if (!hasStructuredScenarios) {
    await updateProgressFile(progressPath, {
      id: scenario.id,
      title: scenario.title,
      priority: scenario.priority,
      status: resolvedStatus,
      steps: result.steps || [],
      observations: result.observations || [],
      notes: result.notes || '',
    })
  }

  if (!coverageManifest) {
    await rewriteLegacyProgressMarkdown({ runDir, scenarios, scenario, result, resolvedStatus })
  }
}
