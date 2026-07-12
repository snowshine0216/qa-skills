Verdict: PASS

Source: /code-review on PR #317
PR comment URL: https://github.com/xuyin_mstr/qa-skills/pull/317#issuecomment-4948742929
Findings: 1 (resolved in Round 2 — see below; 0 remaining)
  - skills/qa-browser-test/scripts/lib/commonSetup.mjs:88-93 (resolveStep) — latent-bug [RESOLVED by d0014be0] — A `From Common Setup CS-N` reference to a block that exists but has zero steps resolved to an empty step list AND zero warnings — the referenced step (and its `expected`) silently disappeared. Reproduced directly in Round 1: `parseCommonSetup` on a `### CS-1` heading with no bullets under it yields `{id:'CS-1', steps:[]}`; `resolveCommonSetupRefs([{action:'From Common Setup CS-1', expected:'...'}], blocks)` returned `{steps:[], warnings:[]}`. `findBlock` returned non-null (the block *was* found), so the "unknown ref" warning path never fired, and `withCarriedExpected([], expected)` short-circuited on `inlined.length === 0`, dropping the expected too — the exact "silent degrade" the module's own header comment says it exists to prevent. Was mitigated at the prompt layer only; no code-level guard, no covering test.

Round 1 notes:
- Reviewed the full diff (139 files, +10070/-159) and did a line-by-line pass over all 32 non-test .mjs source files touched by this PR. Spot-verified `countLedgerRows` and `mergeOperatorOverrides` against real BCIN-8337 golden-fixture data — both correct.
- Per the PR body's own Review Notes, the already-adjudicated/accepted risks (the two `--refine` crash-window P1s, `saveState`'s in-place `updated_at` mutation, the dead `appliesToBlob.includes` carve-out in `spineCoverageValidator.mjs`, the phase-2.5 rerun-not-bootstrap boundary, the two logged deferred-polish minors) were deliberately NOT re-litigated.
- Round-1 verdict was FAIL under the classification rule ("any high-confidence bug → FAIL") — the finding was directly reproduced with real code execution.

## Round 2

- Fix commit: d0014be0 ("fix(qa-browser-test): guard commonSetup resolveStep against empty-block silent degrade"), fetched and re-verified on the updated PR head (origin/claude/qa-plan-structural-coverage-001 at d0014be0).
- Fix shape: `resolveStep` now treats an existing-but-empty resolved block the same as an unknown ref — the referencing step is kept verbatim (action + expected preserved) and a `{ref, action, reason: 'empty block'}` warning is returned in the established warning shape, surfaced through `testPlanBuilder`'s existing unresolved-ref wiring. RED-first test added in `commonSetup.test.mjs` (empty-block case) plus a surfacing pin in `testPlanBuilder.test.mjs`.
- Re-verification (executed, not inferred):
  - Original Round-1 repro re-run against the fixed code: now returns `{steps: [{action: 'From Common Setup CS-1', expected: 'dashboard is visible'}], warnings: [{ref: 'CS-1', action: 'From Common Setup CS-1', reason: 'empty block'}]}` — step and expected preserved, warning visible. Silent degrade eliminated.
  - Covering test files: `commonSetup.test.mjs` + `testPlanBuilder.test.mjs` — 65/65 pass.
  - Full `skills/qa-browser-test` folder: 122 test files / 1543 tests — all pass.
  - Fix diff audit: 3-line guard + comment + 2 tests; mirrors the unknown-ref path exactly; a ref with trailing action text (`From Common Setup CS-3, then click Edit`) to an empty block keeps the whole step verbatim so the trailing text is not lost either. Nothing new surfaced.
- Round-2 follow-up PR comment: https://github.com/xuyin_mstr/qa-skills/pull/317#issuecomment-4948758073
- Round-2 verdict: PASS — zero findings remain (no nit-level findings were recorded in Round 1, so PASS rather than PASS-WITH-NITS per the original classification rule).
