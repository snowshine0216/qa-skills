# Cluster G — Phase 4a per-subcategory timing instrumentation

**Sources:** `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md` #8.
**Subsystem:** performance instrumentation. **Severity:** significant.

## Executive summary

**Problem.** Phase 4a took 19m 48s (1,188,381 ms) in BCDA-9155 — 23% of total run wall-clock. Combined with Phase 4b (11m 35s) and Phase 5a (17m 12s), the synthesis phases account for ~57% of the run. There is no per-subcategory breakdown, so we cannot tell whether a few subcategories dominate (parallelizable) or whether cost is uniform (model-substitution candidate). Any optimization work needs instrumentation first.

**Fix in one line.** After Phase 4a completes, post-process the output draft to compute per-subcategory metrics (scenario count, line count, byte count, estimated proportional duration) and emit a `phase4a_subcategory_breakdown.json` artifact that the cost report surfaces.

**Files touched.**
- `skills/qa-plan-orchestrator/scripts/lib/phase4aBreakdown.mjs` (new) — pure function `buildPhase4aBreakdown(draft, totalDurationMs, totalTokens?)` returning `[{ subcategory, scenario_count, line_count, byte_count, estimated_duration_ms, estimated_total_tokens? }]`.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — after `runSpawnPhase('phase4a')` succeeds, write `phase4a_subcategory_breakdown.json` to `runDir`.
- `lib/cost-tracker/index.mjs` — when aggregating, attach the breakdown to the phase4a stage row under `subcategory_breakdown` (opportunistic file read, not a hard dependency).
- New tests: `skills/qa-plan-orchestrator/scripts/test/phase4aBreakdown.test.mjs`.
- Cost-tracker tests extension at `lib/cost-tracker/tests/index.test.mjs` (where the aggregate logic in `index.mjs` is tested).

**Acceptance criteria.**
- [ ] Replaying BCDA-9155 produces `phase4a_subcategory_breakdown.json` with one row per subcategory, scenario counts matching the draft.
- [ ] `cost_report.json` phase4a row carries the `subcategory_breakdown` array.
- [ ] Sum of `estimated_duration_ms` equals total Phase 4a duration within rounding tolerance (≤1ms).
- [ ] All four `phase4aBreakdown.test.mjs` cases pass.
- [ ] Existing cost-tracker tests still pass.

**Out of scope (deferred).**
- Splitting Phase 4a into per-subcategory parallel sub-tasks (Approach C below) — separate plan, predicated on this instrumentation showing meaningful skew.
- Per-subcategory token attribution from real model calls (Approach A) — only worth doing if the proportional estimate proves misleading.
- Same instrumentation for Phase 4b and 5a — limit scope to 4a (the largest single phase).

## Approaches considered

- **A. Agent-side timestamp markers.** Phase 4a prompt instructs the agent to emit `[TIME: subcategory <name> start/end]` markers around each subcategory pass. ⊕ True wall-clock per subcategory. ⊖ Depends on agent compliance; one missed marker corrupts the whole record; large prompt change increases retry risk.
- **B. Post-hoc proportional estimation (recommended).** After Phase 4a finishes, parse the output draft, count scenarios per subcategory, distribute total phase duration proportionally to scenario count (or, optionally, byte count). ⊕ No agent involvement; deterministic; pure function, fully unit-testable. ⊖ Approximate — assumes uniform time-per-scenario, which may not hold across subcategories with very different reasoning depth.
- **C. Split Phase 4a into per-subcategory sub-tasks.** ⊕ Real per-subcategory data, plus parallelization opportunity. ⊖ Major refactor; out of scope for instrumentation-only goal; only worthwhile after data shows skew.
- **Recommended:** B for now. The point of this plan is to identify whether a few subcategories dominate. Approximate distribution is sufficient for "is one subcategory 5× the size of others?" — accurate enough to inform whether C is worth investing in later.

## TDD step list

1. **RED** — write `phase4aBreakdown.test.mjs`:
   - `parses subcategories and scenarios from a Phase 4a draft fixture` — given a draft with three subcategories of 5/3/2 scenarios, assert the helper returns three rows with the correct counts.
   - `distributes totalDurationMs proportionally to scenario counts; sum of estimates equals input within 1ms` — verify the rounding behavior.
   - `tolerates a draft with one subcategory (returns one row, full duration)`.
   - `tolerates an empty or malformed draft (returns []; does not throw)`.
2. **GREEN** — implement `buildPhase4aBreakdown` as a pure function. Walk the indent tree (subcategory at indent 2, scenarios at indent ≥ 6 with `<P?>` tag). If `qaPlanValidators.mjs:scenarioBlocks` (or similar) is exportable, reuse it; otherwise write a thin local parser. Use scenario count as the primary distribution key; byte count is a secondary signal recorded in the row but not used for the estimate.
3. **RED** — extend `runPhase.test.mjs` (or a new integration test): `phase4a writes subcategory_breakdown.json to runDir`. Use a fixture run that completes Phase 4a; assert the file exists at the expected path and shape matches the helper's output.
4. **GREEN** — wire the call into `runPhase.mjs` after the Phase 4a `runSpawnPhase` succeeds. Pull `totalDurationMs` from the cost-tracker open/close event pair (`cost_events.jsonl`). Write the JSON file to `runDir`.
5. **RED** — add a cost-tracker test: `aggregate attaches subcategory_breakdown to phase4a row when the file exists`. Use a fake run dir with the JSON; assert the aggregate output's phase4a stage row includes the breakdown.
6. **GREEN** — extend `lib/cost-tracker/index.mjs` with a small reader that, for `phase4a` rows only, opportunistically reads `phase4a_subcategory_breakdown.json` from `runDir` and attaches it. Missing file → no attachment; never errors.
7. **REFACTOR** — document the metric in the cost-tracker README (or as inline comments in `phase4aBreakdown.mjs`): the estimation formula, the accuracy caveat ("uniform time-per-scenario assumption"), and the intended use ("identify dominant subcategories before planning splits").

## Regression coverage

- Existing Phase 4a cases (post-validation, retry behavior, output paths) must still pass — the new breakdown step runs after success and writes a separate file.
- Existing cost-tracker aggregation tests must still pass; the breakdown attachment is opportunistic.
- No prompt change → no byte-identical snapshot churn.

## Rollout

1. Land helper + helper tests (steps 1–2).
2. Land Phase 4a wiring (steps 3–4). Now every Phase 4a run produces the breakdown file.
3. Land cost-tracker attachment (steps 5–6). Now `cost_report.json` surfaces the breakdown.
4. Manual verification: replay BCDA-9155, inspect `phase4a_subcategory_breakdown.json` and `cost_report.json`. Confirm subcategories with the highest `scenario_count` are the highest `estimated_duration_ms`. Use the result to decide whether to invest in Approach C (parallel split).

## Risk and caveats

Pure post-hoc estimation can mislead if certain subcategories have heavy reasoning per scenario (e.g., many edge cases packed into a single subcategory but trivial scenarios in another). Document this caveat next to the metric. Operators using the breakdown to pick optimization targets should sanity-check by reading the highest-estimate subcategories' content before committing to a split.
