# Item 001 — Review verdict (captured inline during /ship steps 8-9)

**Verdict: PASS-WITH-NITS** (all blocking findings fixed; documented non-blocking follow-ups remain).

## Review passes performed on this feature
- **10 per-task reviews** (Sonnet for mechanical tasks, Opus for the foundational/safety-critical ones: Tasks 3,5,6,7,8,10). Every Important/Critical finding was fixed and re-verified before the task was marked complete (see `.superpowers/sdd/progress.md` for the per-task record).
- **Whole-branch review (Opus)** — found 1 **Critical**: `runTestPlan` never dispatched `buildTestPlanPromptV2`, so a real v2 run would die at the Stage 3/4 gate loop despite every task-level test passing. Fixed (`bd74edba`), re-reviewed by Opus → Approved. All cross-task coherence + locked non-negotiables verified.
- **Ship pre-landing review** — silent-failure-hunter (Sonnet) + adversarial (Opus).

## Ship pre-landing findings → disposition

### Fixed before landing (`f8450bf0`) — 3 live-path P0s
1. **Stale-manifest resume (adversarial P0).** `generateCoverageExecutionManifest` reused an existing on-disk manifest verbatim without detecting changed inputs → *edit-then-resume-in-place* could silently reduce master coverage past the gate. Now re-derives on resume and, on `content_hash` divergence, **fails loud** (throws an actionable "inputs changed since manifest frozen" error, writes nothing) instead of silently reusing. Unchanged-input resume still reuses verbatim (regression-tested — no spurious halt).
2. **Non-atomic manifest write (silent-failure P0).** The content-addressed manifest (+ `carried_results.json`) now persist via the same `writeJsonAtomic` the rest of the feature uses → no truncation on crash mid-write.
3. **Corrupt-manifest status masking (silent-failure P0).** `showStatus` now distinguishes ENOENT (no v2 run, unchanged) from present-but-unparseable (surfaces `Coverage: ERROR`) instead of silently showing no coverage section.
All three have RED→GREEN regression tests; full skill suite 1980/1980 green.

### Documented follow-ups (non-blocking — do NOT corrupt data or produce false passes; JSON/journal is authoritative)
- **v2 `test_progress.md` checkbox reconciliation not yet wired into the live execution loop.** `updateCheckBoxById`/`reconcileChecksById` are built + tested but unwired; the human-readable markdown checkboxes stay `[ ]` while the authoritative source of truth (journal → `result.json` → `aggregateStatus`) is correct. Same "producer built, consumer wiring deferred" family the task reviews flagged.
- **Dormant-but-tested resume/carry-forward/batching:** `planCheckResume`, `canCarryForwardCheck`, `carryForwardResults`, `batchSecondaryCanaries`, `planCheckExecutionOrder`, `planScratchCleanup` are implemented + tested but have no live caller yet. Their absence means less optimization / staler projection, never wrong coverage. The dangerous `carryForwardResults` false-pass direction is dormant (unreachable today).
- **`handleReviewExhausted` unlink swallow (P1)** and **v2→v1 mid-run plan-downgrade wedge (P1):** edge-case workflows; the wedge fails loud (throws), never a false pass.

These follow-ups are the next integration increment (wire reconciliation + carry-forward into the live loop); tracked here and in the PR body. They are surfaced explicitly, not silently skipped.
