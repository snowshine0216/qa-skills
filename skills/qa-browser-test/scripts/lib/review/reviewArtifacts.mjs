// skills/qa-browser-test/scripts/lib/review/reviewArtifacts.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: materializeReviewResultSnapshot, the best-effort I/O
// helper that snapshots the current review_result.md (v1's root legacy
// artifact, or v2/sharded's derived reviews/test-plan/review_result.md) as an
// immutable content-addressed artifact. Split out of reviewDispatch.mjs (own
// module review-follow-up): this helper's only caller is the final_report stage's
// finalReportSnapshots.mjs, not the review stage itself — reviewDispatch.mjs's
// dispatchShardedReview is called exclusively from reviewStage.mjs's runReview
// and shares no caller or purpose with this one. (Slice 3 said "the
// knowledge-save stage"; wrong when written — runKnowledgeSave never called it.)
import { readFile } from 'node:fs/promises'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { legacyReviewResultFile, reviewResultSummaryFile } from './shardedReviewStage.mjs'

// I/O: materialize the current review_result.md — v1's root legacy artifact, or
// (Task 14) v2's derived reviews/test-plan/review_result.md — as an immutable
// content-addressed snapshot. Neither literal filename is embedded here anymore:
// both paths are resolved through shardedReviewStage.mjs (legacyReviewResultFile /
// reviewResultSummaryFile), the module that now owns both review-result artifact
// names (repositoryBoundary.test.mjs's ALLOWLIST). Mirrors runReview's own
// format check — a v2 manifest with a still-legacy-monolith progress store (the
// transitional shape) uses the ROOT artifact, exactly like the v1 review loop
// does for it. Throws when no review_result.md exists yet for the run's format (a
// run that has never completed the review stage) — the call site is best-effort
// (`.catch(() => null)`).
export async function materializeReviewResultSnapshot(runDir) {
  const progress = await readProgress(runDir).catch((err) => {
    if (err.code === 'PROGRESS_MISSING') return null
    throw err
  })
  const path = progress?.format === 'sharded' ? reviewResultSummaryFile(runDir) : legacyReviewResultFile(runDir)
  const bytes = await readFile(path, 'utf8')
  return materializeDerivedSnapshot({ runDir, stem: 'review_result', extension: 'md', bytes })
}
