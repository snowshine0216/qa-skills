// skills/qa-browser-test/scripts/lib/run-reporting/finalReportSnapshots.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: the immutable,
// content-addressed snapshots the summarizer prompt cites (Task 5) instead of the mutable
// root artifact names. Snapshots land under <runDir>/derived/ and are idempotent, so
// re-entering final_report after a failed dispatch re-derives the identical paths.
import { materializeObjectsSnapshot } from '../object-provisioning/objectsRepository.mjs'
import { materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'
import { materializeReviewResultSnapshot } from '../review/reviewArtifacts.mjs'

// I/O: all three snapshots, each independently best-effort. Any of them may legitimately be
// absent — a v1 run with no objects to create, a run that never reached review — and
// buildFinalReportPrompt degrades to an explicit unavailability note rather than crashing
// final_report over a missing citation. The catch is PER snapshot, not around the whole
// batch, so one unavailable artifact cannot suppress the ones that are available.
export async function materializeFinalReportSnapshots(runDir) {
  const [progress, objects, review] = await Promise.all([
    materializeProgressSnapshot(runDir).catch(() => null),
    materializeObjectsSnapshot(runDir).catch(() => null),
    materializeReviewResultSnapshot(runDir).catch(() => null),
  ])
  return {
    progressSnapshotPath: progress?.path ?? null,
    objectsSnapshotPath: objects?.path ?? null,
    reviewSnapshotPath: review?.path ?? null,
  }
}
