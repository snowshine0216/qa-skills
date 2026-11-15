# Milestone 1 review fixes (2026-11-14)

Source: code-reviewer and security-auditor persona reports on `c1b6345c7..8ad20c84c`.
Each fix is test-first. The answer key is recounted after batch A–D, before owner sign-off.

## A. Metric semantics
- [x] CR-M1 hand-only rows (`facts.inSummary: false`) leave `review.*`, `fallback` and `misclassified` populations; they stay in `hand.*`.
- [x] CR-M6 `hand.product-recall-observed` hit is always `facts.hand === 'product'`; an owner override only decides membership.
- [x] CR-m `misclassified` hit only for triage script / image / env; not-assessed, unknown and known are outside the population.
- [x] CR-m `hand.product-recall-observed` population is every hand-checked TC (`hand !== null`, fallback included).

## B. Reader completeness (no silent drops)
- [x] CR-M3 quarantine `NO_VERDICT_TABLE` (hand report without a verdict table), `UNDATED` for every kind, `NO_TC_ID` for implement / push / owner summaries without TC ids.
- [x] CR-m bare `PRODUCT` result → `product`.
- [x] CR-m conflicting duplicate summary rows → `DUPLICATE_TC_CONFLICT` warning.
- [x] CR-m dates matched per path segment, innermost first; year bounded 2020–2039.

## C. Collector and store
- [x] CR-M2 rows a complete Grok read no longer emits get a `retired` revision; `latestRows` hides retired rows.
- [x] CR-M4 rejected rows go into the owning source's receipt (`partial`); receipts are written in the same transaction as rows.
- [x] CR-m `status --as-of` is validated.

## D. Fix episodes
- [x] CR-M5 one row per episode: `fix:grok:<tc>:<episode start>`; a new episode starts after a gap of more than 14 days; bounce proof keeps its own date.

## E. Security
- [x] SEC-H1 listing with `--numeric-owner`; entry-count cap; post-extract real-size check.
- [x] SEC-M1 reject requests whose `Host` is not loopback (403).
- [x] SEC-M2 `POST /api/refresh` requires `X-Scorecard: 1` and a same-origin (or absent) `Origin`.
- [x] SEC-L1 copy the archive once to a private temp file; hash, list and extract the copy.
- [x] SEC-L2 candidate files: no symlinks, regular files only, size cap.
- [x] SEC-L3 500 responses carry no internal message.
- [x] SEC-I CSP and X-Frame-Options headers; corrections grouped with a Map.

## Declared, not fixed in Milestone 1
- `lastGood` is not filled in for `error` results (needs result history; Milestone 2).
- Collect runs synchronously inside the server process; long collects block the dashboard (child process in Milestone 2).
- O(n²) map copies in assemble/joins: fine at today's scale (hundreds of rows).
- `parseOwnerSummary` misses the plan-only OWNER_SUMMARY shape (`### TC… —` headings, `failedTcs` row). 19 real files are now
  visibly quarantined as `NO_TC_ID` instead of silently dropped. They feed `fix.*` only, which stays unavailable until GitHub is
  collected; fix the parser in Milestone 2 (example: `~/Work/qa-runs/20261029-afternoon/fix-plans/TimeoutNotification/OWNER_SUMMARY.md`).

## F. Consolidated review pages (owner request after Checkpoint D, 2026-11-14)
The owner found the answer key wrong for 2026-11-10: that day had no summary JSON, only a hand
report, so the reader saw 8 hand-only TCs. The owner collected all 39 review pages into
`~/Work/qa-runs/review-html/` (`MANIFEST.txt` there lists sources and hashes).
- [x] Parse every table with a `Class`/`Classification` header across the seven page layouts
  (10-14 → 11-12); `.prior.html` is superseded and skipped; ids expand `_04/05/06` and `_02-05`.
- [x] Rows exist for every TC on the page or in the JSON. Owner decisions: metrics score the
  **first call** (summary JSON, else the page); the page class is `finalTriage`; **a later hand
  revision on the page counts as a false first call** (to possible-prod = missed product issue,
  away from it = false prod call).
- [x] Dashboard: "Revised on the review page" panel; worksheet shows First call / Final (page).
- Real data: 36 pages parsed, 4 superseded copies skipped, 897 TC rows (was 318), 0 hand-only rows,
  5 revisions (all reporteditor 10-30). Pages exist for 20 days from 2026-10-14.

## Verification (2026-11-14)
- Every item above has a test that failed first. `npx vitest run skills/harness-scorecard`: 29 files, 378 tests pass.
- Answer key recounted (`answer-key.md`): 8 of 73 TC rows are hand-only, so review metrics run on 65 rows.
  `review.coverage` 61/65, `review.prod-recall-observed` 4/8, `misclassified` 4/8, `fallback` 4/65 (was 11/73: the 7 hand-only
  fallbacks were wrongly counted). Pinned in `answerKey.test.mjs`; still awaiting owner sign-off.
- Real ledger: re-collect wrote 335 revisions (new `inSummary` fact) and retired the 17 old-id fix rows; a second collect wrote 0.
  `review.coverage` 280/290, `review.prod-precision` 5/18 (4 pending), `review.prod-recall-observed` 5/9, `misclassified` 4/9,
  `hand.conclusive` 42/50, `hand.product-recall-observed` 12/12, `fallback` 10/290.
  Quarantine 31: 19 NO_TC_ID, 9 NO_VERDICT_TABLE, 3 AMBIGUOUS_FAIL.
- Server: non-loopback Host → 403; refresh without `X-Scorecard` → 403; CSP and X-Frame-Options present. Browser (playwright-cli):
  page renders under the CSP with 0 console errors, Refresh POST → 200; evidence in
  `output/playwright/harness-scorecard/m1-review-fixes-{desktop,mobile}.png`.
