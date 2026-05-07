# Cluster D — Phase 0/2/7 token accounting

**Sources:** `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md` #2.
**Subsystem:** cost reporting. **Severity:** minor.

## Executive summary

**Problem.** Phases 0, 2, and 7 are orchestration phases (not LLM-driven), so they never emit a `RUN_USAGE` block. The cost-tracker at `lib/cost-tracker/index.mjs:98` defaults `tokens_source` to `'not_reported'`, and at `:121` counts `'not_reported'` as a missing stage. In BCDA-9155 this produced `totals.tokens_missing_stages = 3` even though there is no LLM usage to miss. Cosmetic but skews the run-health metric.

**Fix in one line.** Introduce an explicit `'n/a'` (non-LLM) source value; have phase 0/2/7 emit a sentinel zero-token usage record carrying that source, and update the totals reducer to count `'n/a'` as covered.

**Files touched.**
- `lib/cost-tracker/index.mjs:98-121` — accept `'n/a'` as a valid `tokens_source`; treat it as covered (not missing) in `tokenTotals` reducer.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:170-189` — `runPhase0`, `runPhase2`, `runPhase7` write a synthetic usage record at exit.
- New helper (small, ~15 lines): `lib/cost-tracker/recordNonLlmUsage.mjs` (or extend the nearest existing usage emitter rather than creating a new file if one fits cleanly).
- Tests: `lib/cost-tracker/tests/index.test.mjs` (the totals reducer lives in `index.mjs`), `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`.

**Acceptance criteria.**
- [ ] BCDA-9155-style fixture run produces `cost_report.json` with `totals.tokens_missing_stages: 0`.
- [ ] phase0/2/7 stage rows show `tokens_source: 'n/a'` and zero token counts.
- [ ] Existing LLM phase rows continue to show `'block'` or `'estimated'` unchanged.
- [ ] Cost-tracker enum values are documented in code/comments: `'block' | 'estimated' | 'n/a' | 'not_reported'`.

**Out of scope.** Adding real instrumentation for non-LLM costs (filesystem I/O time, sub-process latency, etc.) — that is a separate observability project. This plan only fixes accounting bookkeeping.

## Approaches considered

- **A. Skip non-LLM phases from token counting entirely.** The cost-tracker filters phase 0/2/7 from `tokens_missing_stages`. ⊖ Hard-codes phase IDs in the generic tracker; bad coupling between shared lib and orchestrator.
- **B. New `'n/a'` source value emitted by the phase itself (recommended).** Phase declares its own non-LLM nature; cost-tracker just reads it. ⊕ No special-casing in shared lib; future non-LLM phases get correct accounting for free; explicit semantics.
- **C. Heuristic: cost-tracker infers `'n/a'` when `duration_ms < threshold` and tokens are zero.** ⊖ Wrong if a real LLM call returns zero tokens due to a bug; hides defects.

## TDD step list

1. **RED** — add test in `lib/cost-tracker/tests/index.test.mjs`: `aggregate counts n/a source as covered, not missing`. Pass a fixture with one stage where `tokens_source: 'n/a'`; assert `totals.tokens_missing_stages === 0` and `tokens_covered_stages === 1`.
2. **GREEN** — change `lib/cost-tracker/index.mjs:120-121` so the predicate is `tokens_source !== 'not_reported'` (covered) vs `tokens_source === 'not_reported'` (missing). `'n/a'` falls into covered.
3. **RED** — add test in `scripts/test/runPhase.test.mjs`: `runPhase0 emits n/a usage record`. Stub minimal phase0 dependencies; assert the emitted usage record carries `source: 'n/a'`. Add equivalent tests for `runPhase2` and `runPhase7`.
4. **GREEN** — add a `recordNonLlmUsage(stage, attempt, runDir)` helper and call it at the end of `runPhase0`, `runPhase2`, `runPhase7`.
5. **REFACTOR** — document the source enum in the cost-tracker README or as an inline JSDoc comment listing `'block' | 'estimated' | 'n/a' | 'not_reported'`.

## Regression coverage

- Existing cost-tracker aggregation tests (covered/missing/effective totals) must still pass.
- Existing `runPhase.test.mjs` cases must still pass — the new sentinel must not interfere with phase status, error propagation, or downstream aggregators.
- `costTrackerHook.test.mjs` smoke tests should still pass.

## Rollout

1. Land cost-tracker change first (steps 1–2). With no phase emitting `'n/a'` yet, behavior is unchanged.
2. Land phase0/2/7 emission (steps 3–4) second. After this, cost reports for new runs show three covered phases instead of three missing ones.
3. Manual verification: rerun a small fixture; confirm `totals.tokens_missing_stages` drops from `3` to `0` and the three rows show `'n/a'`.
