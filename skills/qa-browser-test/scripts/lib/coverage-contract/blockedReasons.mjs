import { SCHEDULING_BLOCK_CODES } from './unitScheduling.mjs'
import { updateScenarioStatus } from '../run-context/workflowState.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { writeLegacyProgress } from '../progress-tracking/progressRepository.mjs'

// Same marker parseTestProgress.mjs's isV2Document / progressStore.mjs's
// refuseLegacyMutation key on — duplicated (not imported) by the same convention those
// modules already use: this detector is deliberately private, each module re-derives it
// locally rather than sharing an import.
const V2_MONOLITH_MARKER_RE = /coverage_contract_version:\s*2\b/

// I/O: persist WHY each still-pending unit didn't run before the execution stage
// completes with none selected — task.scenarios always; the v2 progress store too,
// whichever shape it is currently in. A canonical (sharded) store mutates through the
// single-writer runtime-actor path (mutateProgressUnit). A v2 run still on the legacy
// monolith (review finding #2 — this used to be a silent skip, letting test_progress.md
// diverge from task.json forever for exactly these runs) reuses the SAME patch mechanism
// production reconcile already uses for this shape (progressReconcileV2.mjs's
// reconcileV2Monolith/applyProjectionToMonolith): progressMdWriter.mjs's whole-file
// updateScenarioStatus, never mutateProgressUnit — mutateProgressUnit explicitly REFUSES
// to touch a legacy v2 monolith (PROGRESS_MIGRATION_REQUIRED, progressStore.mjs's
// refuseLegacyMutation) because the sharded store's single-writer contract does not
// apply to it. v1 runs (coverageManifest null) update task.json only — v1's monolithic
// progress doc has no per-unit status machinery for this, so it stays untouched, exactly
// like every other v1 write in this stage. A v2 run with no progress artifact at all yet
// (LEGACY_RESUME_NO_TEST_PROGRESS) also skips the progress write — there is nothing to
// mutate. Exported for the same reason as SCHEDULING_BLOCK_CODES above — a focused test
// on the allowlist itself, independent of driving a whole execution stage through a live
// scenario shaped to trigger it.
export async function persistBlockedReasons({ task, runDir, blocked, coverageManifest }) {
  const persistable = [...blocked.entries()].filter(([, reason]) => SCHEDULING_BLOCK_CODES.has(reason?.code))
  if (persistable.length === 0) return task

  const updatedTask = persistable.reduce(
    (acc, [unitId, reason]) => updateScenarioStatus(
      acc, unitId, 'blocked', { status_reason: reason },
      coverageManifest ? { manifest: coverageManifest } : {},
    ),
    task,
  )

  if (coverageManifest) {
    const progress = await readProgressOrNull(runDir)
    if (progress?.format === 'sharded') {
      const { updateUnitStatus } = await import('../progress-tracking/progressMdWriter.mjs')
      const { mutateProgressUnit } = await import('../progress-tracking/progressStore.mjs')
      for (const [unitId, reason] of persistable) {
        await mutateProgressUnit(runDir, unitId, 'runtime', (block) =>
          updateUnitStatus(block, 'blocked', JSON.stringify(reason)))
      }
    } else if (progress?.assembledText && V2_MONOLITH_MARKER_RE.test(progress.assembledText)) {
      const { updateScenarioStatus: patchMonolithStatus, UNIT_STATUS_LABEL } = await import('../progress-tracking/progressMdWriter.mjs')
      const { statusText } = await import('../progress-tracking/progressGroundTruth.mjs')
      const patchedMd = persistable.reduce(
        (md, [unitId, reason]) => patchMonolithStatus(md, unitId, statusText(UNIT_STATUS_LABEL.blocked, JSON.stringify(reason))),
        progress.assembledText,
      )
      await writeLegacyProgress(runDir, patchedMd)
    }
  }

  return updatedTask
}
