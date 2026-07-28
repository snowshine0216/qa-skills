// skills/qa-browser-test/scripts/lib/pipeline/resumePolicy.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the resume/retry-skipped policy helpers,
// shouldRetrySkipped and liftSkippedToPending.

// True when caller asked us to retry stages that were previously skipped.
// Set by run.sh --reconcile-progress (RECONCILE_PROGRESS=1) or by an explicit
// QA_BROWSER_RETRY_SKIPPED=1 escape hatch.
export function shouldRetrySkipped() {
  return process.env.RECONCILE_PROGRESS === '1' || process.env.QA_BROWSER_RETRY_SKIPPED === '1'
}

// Pure: return a new task with any 'skipped' stages converted back to 'pending',
// clearing their skipped_reason. Idempotent — if no stage is skipped the input
// task is returned unchanged. Used by --reconcile-progress for after-the-fact replays.
export function liftSkippedToPending(task) {
  const updated = { ...task.stages }
  let changed = false
  for (const [k, v] of Object.entries(updated)) {
    if (v?.status === 'skipped') {
      updated[k] = { ...v, status: 'pending', skipped_reason: undefined }
      changed = true
    }
  }
  return changed ? { ...task, stages: updated, status: 'in_progress' } : task
}
