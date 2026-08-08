# Residual Feedback and Repair Fix Report

## Scope

This change addresses only the two confirmed external re-review findings from `final-fix-rereview.md`: immutable Feedback submission status (N1/I4) and idempotent replay of completed legacy Feedback effects (N2/I5).

## Root Cause

Feedback rows were projected through the same mutable artifact/current-state status path as Queue rows. Although `submission_status` was persisted and exposed, the reader put the current status into `visible_status`, which is also the status-filter and renderer contract. A feedback item submitted at Needs process therefore became Processed after `processing.completed`.

Completed schema-v1 claims can reference feedback and Activity records written before historical context fields existed. Duplicate reconciliation compared missing fields (`undefined`) with modern null or derived values, including `feedback_type: artifact`, and rejected the stable IDs as conflicts.

## RED

Before the implementation change:

```text
npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs

2 failed, 31 passed
- Feedback submitted as Needs process was filtered out after the artifact became Processed.
- A completed legacy claim with existing feedback and Activity records failed: Feedback event ID conflict.
```

## GREEN

Feedback projections now use persisted `submission_status` as `visible_status` when it is present; only records without it retain the legacy current-status fallback. Queue and Decision status selection remains unchanged.

Duplicate effect comparison now accepts a missing schema-v1 historical field only when the persisted legacy record lacks that field. A schema-v1 record that explicitly carries the field, and schema-v2 records, remain strict conflict checks.

Verification completed:

```text
npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs
3 files passed, 33 tests passed

npx vitest run tools/knowledge-dashboard/test/governanceRoutes.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
4 files passed, 60 tests passed

npx vitest run tools/knowledge-dashboard/test/feedbackStore.test.mjs tools/knowledge-dashboard/test/reviewJournalRepair.test.mjs tools/knowledge-dashboard/test/cmdRepairReviewJournal.test.mjs tools/knowledge-dashboard/test/journeyJournal.test.mjs
4 files passed, 42 tests passed

git diff --check
passed
```

## Files

- `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- `tools/knowledge-dashboard/lib/feedbackStore.mjs`
- `tools/knowledge-dashboard/lib/journeyJournal.mjs`
- `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`
- `tools/knowledge-dashboard/test/feedbackStore.test.mjs`

## Concerns

The compatibility rule is intentionally bounded to omitted schema-v1 historical fields (`source_path`, `submission_status`, retrieval context, and `feedback_type`). It does not normalize or rewrite persisted records, and does not relax comparison where a legacy record carries the field or where a schema-v2 effect is replayed.
