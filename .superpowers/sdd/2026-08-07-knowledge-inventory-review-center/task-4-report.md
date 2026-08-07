# Task 4 Report: Review Center API and Server Projections

## Implementation Summary

- Added the pure `createReviewCenterReader` projection. It joins digest-bound inventory, review state, canonical feedback, and journal history into Queue, newest-first Feedback, human-only Decisions, seven-status counts, and an attention count.
- Added current/stale classification and local evidence paths for artifact, feedback, journal, and review-state records.
- Added read-only `/api/review-center`, `/api/review-center/feedback`, and `/api/review-center/decisions` endpoints with deterministic `artifact_id`, `status`, `current`, and `kind` filters.
- Added the same review summary to `/api/summary`, including `attention_count`, and added three client API methods without a UI implementation.
- Context now enriches review projection inputs with exact current content digests. This makes persisted review state and current/stale history agree for live server requests.

## TDD Evidence

1. RED: `npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
   - Failed before implementation with `Cannot find module '../lib/reviewCenterReader.mjs'`.
2. GREEN: `npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
   - Passed: 1 test file, 1 test.
3. RED: `npx vitest run tools/knowledge-dashboard/test/server.test.mjs`
   - After valid feedback and transition setup, the added route test received `404` for `/api/review-center`, which is the intended missing-route failure.
4. GREEN: `npx vitest run tools/knowledge-dashboard/test/server.test.mjs -t 'exposes deterministic Review Center'`
   - Passed: 1 test, 35 skipped.

## Verification

### A1

Command: `npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`

Result: PASS, 1 test file and 1 test passed.

### A2

Command: `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs`

Result: 57 passed, 2 failed. Both failures are the documented pre-existing legacy assertions:

- `runs arbitrary retrieval only over approved searchable inventory` at `server.test.mjs:416`; the assertion still expects legacy `processed`/`approved` retrieval statuses.
- `persists feedback for every inventory status without changing knowledge or governance` at `server.test.mjs:1192`; the assertion expects `processed`, while the current normalization exposes `published`.

The new Review Center API test passes in this run.

### A3

Command: `npx vitest run tools/knowledge-dashboard/test/retrievalLab.test.mjs skills/strategy-knowledge/scripts/test/retrieval/catalogEligibility.test.mjs`

Result: PASS, 2 test files and 9 tests passed.

### E1

Captured API snapshot: `output/verification/knowledge-review-center/stage-4/api-snapshot.json`.

It includes `queue`, `feedback`, `decisions`, seven-status `counts`, `attention_count`, and public `roots`.

### E2

Captured stale projection: `output/verification/knowledge-review-center/stage-4/stale-projection.json`.

After changing the fixture artifact digest, the queue row returned to `needs-review` and both its old feedback and human decision remain visible with `state: "stale"` and `current: false`.

## Files Changed

- `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- `tools/knowledge-dashboard/lib/governanceContext.mjs`
- `tools/knowledge-dashboard/lib/governanceRoutes.mjs`
- `tools/knowledge-dashboard/lib/viewModels.mjs`
- `tools/knowledge-dashboard/server.mjs`
- `tools/knowledge-dashboard/static/api.js`
- `tools/knowledge-dashboard/test/server.test.mjs`

## Self-Review

- Pure projection code does not perform I/O or mutate supplied collections.
- Output rows include stable artifact IDs, exact digests, visible statuses, latest comment/reason, actor/time, stale/current state, and local evidence paths.
- Feedback ordering is newest-first; decision history is limited to human review transitions and excludes sync/evaluation activity.
- Queue and counts exclude system records; attention is exactly Needs review plus Needs process plus Changes requested.
- All touched library modules remain below 200 lines and functions below 50 lines.
- `git diff --check` passed before staging.

## Concerns

The repository retains the two known legacy server assertions described under A2. They are unrelated to this stage and were not changed to mask the baseline behavior.
