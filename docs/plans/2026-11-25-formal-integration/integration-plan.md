# Formal integration roadmap (TLA+ and Bombadil)

Status: owner direction 2026-11-25 ([ADR 0059](../../adr/0059-formal-integration-direction.md)) · tools in [SPEC.md](SPEC.md)
· evidence: [R6 results](../2026-11-24-formal-coverage-scorecard/r6-results.md),
[comparison](../2026-11-24-formal-coverage-scorecard/r6-comparison.md).

The owner's goals: TLA+ (1) **stress-tests the plan** and (2) **widens the test plan**; Bombadil is made useful by
**giving it fixtures** and **widens testing scope beyond the plan, to find more bugs**. Each track below is a set of
thin slices with an acceptance check and a gate. Nothing here is built yet except what SPEC.md delivers (T0).

## T0. Tools (SPEC.md, this branch)

Heatmap + rule board + storyboard in the Formal tab; `model-walks.mjs`; trace-validation spike. Status in
[todo.md](todo.md).

## T1. TLA+ stress-tests the spec and plan

| Slice | What | Acceptance |
|---|---|---|
| T1.1 Assumption switches | Each "Inference (Qn)" in a feature module becomes a CONSTANT (e.g. `RemovalIsWorkingEdit`, `OfferedWhilePaused`, `ClearAllArmsUndo`); a runner sweeps the combinations | A decision table per plan: answer combination → rules broken (with the shortest path); goes into the briefing next to each Qn |
| T1.2 AC → rule lint | Every acceptance criterion in the sources maps to a rule, a reach target, or "not modelled: reason" | `check-model-coverage` (or a sibling) fails on an unmapped AC |
| T1.3 Hostile base actions | Base model gains: server refuses a removal (dependent), request in flight + click while pending, network failure, session timeout (exists), new blank report (`WithTemplate`) — BG rows first | Blind re-run of BCIN-6386-formal reaches ≥ 5 of the 8 missed defects' combinations (10867, 10868, 10869, 10888, 10935, 10875, 10911, 10886) |
| T1.4 Bounds sweep | Re-check with larger MaxVer / MaxUndo / 3 units | Same rule results, or new breaks recorded as results |
| T1.5 Shift left | Model step runnable on the design comment alone (before the PRs land) | Questions reach developers before code review; record lead time on the scorecard |

Gate: the T1.3 blind re-run. If it does not reach more of the escapes, the base stays as is and T1 keeps only T1.1/T1.2.

## T2. TLA+ widens the plan

| Slice | What | Acceptance |
|---|---|---|
| T2.1 Model step in the canonical path | The skeleton's model step (step 6) is the default for stateful features on a registered surface; skipped with a one-line reason otherwise | SKILL.md and the coverage guide say so; `check-briefing` passes |
| T2.2 Walks into the plan | `model-walks.mjs` output becomes cases (or case steps) in the detailed stage: one case per walk, citing the arrows | Detailed stage of a pilot lists walks; testers run walks, not single arrows |
| T2.3 Merge, do not fork | One plan per feature: the model's extra arrows add cases to the normal plan; the non-model lenses stay mandatory | No "-formal" plan folders after the pilot |
| T2.4 Second pilot | One more feature end to end (plan → qa-test-run) with the model, compared with a blind no-model plan | Defects found per plan and cost on the scorecard |

Gate: T2.4. Adopt by default only if the model plan finds at least as many real defects at ≤ 25% more cost.

## T3. Bombadil: fixtures and wider scope

| Slice | What | Acceptance |
|---|---|---|
| T3.1 Fixture catalog | Reports built once per surface, recorded in `strategy-object-inventory`: F1 metric used by a derived metric; F2 view filter on a grid attribute; F3 threshold on a metric; F4 page-by; F5 Metric Names with several metrics; F6 prompted / custom group / consolidation; F7 blank report from a template; F8 minimal 1 attribute + 1 metric (matches the model units for trace validation) | Each fixture copied per run into the lane's My Reports; inventory diff stays clean |
| T3.2 Reachable feature controls | Custom actions with a mouse move first (the chip "x" overlay), Remove All, drag-out, pause/resume, undo/redo, add back, Close → Don't Save, rapid-click bursts | Able-to-fail in grid mode breaks INV_GONE_STAYS_GONE within 90 s |
| T3.3 Model rules as properties | `modelObs` extractor (T0 spike) + properties from the model: INV_RFR_RESETS_UNDO, INV_ASK (unsaved → close asks), INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT; product oracles: stale grid (chips vs grid headers), panels vanish, spinner never clears, server error dialog | Each property has an able-to-fail check |
| T3.4 Trace validation as oracle | Every run with `modelObs` is checked by `check-trace.mjs`; a rejected prefix is a lead with the exact step | One live run checked end to end |
| T3.5 Infrastructure | A dedicated non-shared lane account, a persistent report-mode application, logout per run, automated replay of the action window (Playwright) | **Owner approval needed** (shared environment) |
| T3.6 Known-bug backtest (the ADR 0057 gate) | 10–30 min per fixture on the current build, aimed at the 8 Will Not Fix BCIN-6386 defects still present (10867 F2, 10868/10888 Close path + failure injection, 10869 F1, 10870 F1 + undo, 10886 F3, 10911 F7, 10935 bursts) | ≥ 1 replay-confirmed finding → revisit ADR 0057 |
| T3.7 Beyond the plan | Nightly rotation over fixtures and neighbouring surfaces (consumption, prompts, dashboard editor) with generic + model properties; confirmed findings → defect triage → a new plan lens or BG row | Findings per week and their replay rate on the scorecard |

Gate: T3.6. Without a confirmed finding, close the lane and keep only the fixtures for manual runs. **Passed
2026-11-25** (BCIN-10869 3/3, BCIN-10870 2/3; [backtest-results.md](backtest-results.md)); the lane is un-parked by
[ADR 0060](../../adr/0060-property-exploration-lane-unparked.md), outside qa-test-run until T3.7 measures new findings.

## Order

T0 → T1.1, T1.2, T3.1, T3.2 (parallel, no shared-environment change) → T3.5 (owner) → T3.3, T3.4, T3.6 → T1.3 →
T2.1–T2.4 → T3.7.
