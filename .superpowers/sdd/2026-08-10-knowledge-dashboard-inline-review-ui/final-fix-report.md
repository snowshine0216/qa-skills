# Final fix report — Knowledge Dashboard inline review UI

## Outcome

Resolved the four final-review blocker groups without changing review/promotion mutation routes, payloads, event schemas, status transitions, or durable storage contracts.

## Fixes

1. **Complete staging previews before Queue actions**
   - Queue ready previews now reuse the same staging composition as Inventory: **Candidate publication** followed by **Bounded source proposal JSON**.
   - Resolver-shaped absolute paths are presentation-normalized to relative `knowledge/...` paths; the underlying preview payload is not mutated.
   - Expanded desktop rows give exact content four grid columns and keep rationale/actions co-visible; responsive layouts stack exact content before actions.

2. **Exact content cannot disappear during a frozen attempt**
   - Pending and retryable attempts make the content toggle non-collapsible.
   - The exact preview, frozen rationale, inline outcome, and Retry control remain on the same row.

3. **Acted/rebound rows survive status-filter drift**
   - Successful Queue actions refresh the exact preview, retain their inline resulting-status message, and transiently pin the refreshed row even when its result no longer matches the active filter.
   - Authoritative conflict recovery applies the same transient visibility to the rebound row and inline error.
   - Pins now accumulate immutably and deduplicate IDs, so a completion and a later recovery remain visible together under the retained filter.
   - Any subsequent operator filter change clears the transient pin and restores normal filtering.

4. **Size and interface cleanup**
   - `reviewCenterController.js` is now a 32-line composition root. Preview orchestration, submission/recovery orchestration, and immutable state helpers live in focused modules, all below 200 lines and with no function above 50 lines.
   - Removed the undocumented three-argument `updateInlineRationale` compatibility overload; all callers use the explicit `(surface, id, digest, rationale)` signature.
   - Extracted projected-inventory construction from `createGovernanceContext`, reducing that function below 50 lines without changing its returned context.
   - Registered all extracted browser modules in the static allowlist and its server regression test.

## Regression coverage

- Staging Queue preview contains both named sections, preserves order before rationale/actions, and exposes only relative paths.
- Pending/retryable attempts cannot collapse the exact Queue preview; frozen content, rationale, and Retry remain co-visible.
- Successful actions and authoritative recovery keep a changed-status row visible under the old status filter with its result/error.
- A two-row completion followed by authoritative recovery retains both transient Queue rows; re-pinning an existing row does not duplicate it.
- A later filter edit releases transient visibility.
- Static module allowlist serves every extracted controller module.

## Verification

- `npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs` — **103 passed**.
- `npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs` — **48 passed**.
- `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs` — **78 passed**.
- Focused review/governance/server suite (12 files, excluding unrelated feedback-store process-race tests) — **exit 0**.
- Isolated `feedbackStore` lock-owner-kill regression — **1 passed**. When run concurrently with the full focused set, feedback-store subprocess timing was flaky (first 1, then 4 process-start failures); no files in that subsystem changed.
- Acorn AST line audit — no touched controller/governance function exceeds 50 lines; every new/refactored module is below 200 lines.
- `git diff --check` — **passed**.
- Live Playwright CLI verification against `http://127.0.0.1:4329/#/review-center` — expanded a real staging proposal and confirmed Candidate publication, Bounded source proposal JSON, relative `knowledge/...` paths, and co-visible rationale/actions. Evidence: `output/playwright/knowledge-review-center/inline-review-ui/final-fix/queue-staging-preview.png`.
