# Formal methods integration direction: TLA+ stress-tests and widens plans; Bombadil widens scope with fixtures

## Status

Accepted as direction, 2026-11-25 (owner, in chat, after the R6 pilot results). Each adoption step below still has
its own measurement gate. Amends [ADR 0057](0057-property-exploration-lane-pending.md) (the run lane stays parked until
its gate passes; the work to reach the gate now has a defined shape). Consistent with
[ADR 0056](0056-feature-behavior-models-not-adopted.md) / [ADR 0058](0058-report-working-instance-base-model.md).

## Context

The R6 pilot ([r6-results.md](../plans/2026-11-24-formal-coverage-scorecard/r6-results.md)) showed:

- TLA+ widened state-combination coverage: 62 of 120 model arrows mapped vs ~19 (old plan at freeze) and 32 (old
  final r2), for about the same AI time ($11.63 / 24.7 min vs $8.45 / 25.5 min; model steps $2.01, 17%). It raised
  Q4 (does a removal survive a session timeout?) before testing and opened BG-16..18.
- It did not reach most real defects: of 14 linked defects the pilot plan reaches 3 (+1 partly, +2 locale-dependent);
  the old runs found 12. Eight need things outside the model: a server refusal by a dependent, request timing, a
  chained failure, a new blank report.
- Bombadil ran safely (boundary held, 14,378 states) but produced no confirmed finding, and the feature rule was not
  effectively checked (clicks rarely reached the chip "x"; able-to-fail did not break). The fixture had no
  dependents, so 5 of the 8 defects still present on the build were out of its reach.

## Decision

1. **TLA+ stress-tests the spec and plan.** A model step runs on the feature sources before (or alongside) the plan
   draft on any surface with a registered base model. Every acceptance criterion becomes a rule; every inference
   becomes a CONSTANT switch, so TLC produces a decision table ("if the answer is X, rule Y breaks") that feeds
   questions and alignment rows with a counterexample storyboard. The base model gains hostile-environment actions
   (server refusal by a dependent, request in flight / click while pending, network failure, session timeout, new
   blank report), the gap the pilot's missed defects point to.
2. **TLA+ widens the plan, it does not replace it.** Model arrows merge into the normal plan as cases or as model
   walks (`model-walks.mjs`); arrows not tested keep a reason. The coverage guide's non-model lenses (dependents,
   timing, object and report types, hosts, locales, new objects) stay mandatory.
3. **Bombadil widens testing scope beyond the plan, driven by fixtures.** A fixture catalog per surface (reports built
   to expose bug classes: dependents, thresholds, page-by, Metric Names, prompts, blank reports, a minimal fixture
   matching the model's units) feeds targeted action generators and properties transcribed from the model rules. Its
   findings go through the 2-of-3 replay gate; a confirmed finding becomes a defect candidate and a new plan lens or
   BG row. It stays out of qa-test-run until the known-bug backtest (the 8 Will Not Fix BCIN-6386 defects still in
   the product) yields at least one replay-confirmed finding.
4. **Implementation checking uses trace validation, not proofs.** TLAPS proofs would prove facts about the model only;
   nothing links the model to the product code. Observed runs (Playwright walks, Bombadil traces with a model
   observation extractor) are checked by TLC against the model instead.

## Consequences

- New tools (SPEC [formal-integration](../plans/2026-11-25-formal-integration/SPEC.md)): the Formal tab heatmap,
  rule board and storyboard; `model-walks.mjs`; the trace-validation spike.
- The integration roadmap and its gates live in
  [integration-plan.md](../plans/2026-11-25-formal-integration/integration-plan.md).
- Shared-environment needs (a dedicated non-shared lane account, a persistent report-mode application, fixture
  reports) need owner approval before the Bombadil backtest.
- 2026-11-26: the T3.6 gate passed (BCIN-10869 and BCIN-10870 replay-confirmed); the lane is un-parked by
  [ADR 0060](0060-property-exploration-lane-unparked.md), still outside qa-test-run.
