# The property exploration lane is un-parked: fixture-driven Bombadil runs with the replay gate, as a separate lane

## Status

Accepted, 2026-11-26 (owner, in chat: "yes revisit ADR0057"). Revisits [ADR 0057](0057-property-exploration-lane-pending.md),
whose "Revisit when" condition was met on 2026-11-25. Builds on [ADR 0059](0059-formal-integration-direction.md)
decision 3. Evidence: [backtest-results.md](../plans/2026-11-25-formal-integration/backtest-results.md).

## Context

ADR 0057 parked the Bombadil lane until unattended runs produced at least one finding that passes the 2-of-3
human-paced replay gate. ADR 0059 set the work to get there: fixtures built to expose bug classes, reachable feature
controls, model rules as properties, a dedicated lane account, and an automated replay of the action window.

The known-bug backtest (2026-11-25, tec-l-1183620, 7 runs of 5–10 min on fixtures F1–F5, F7, F8, about 2 h 25 min
of live time) met the condition:

- **BCIN-10869** CONFIRMED 3 of 3: "x" on a metric a derived metric uses raises "analytical engine failed"; after OK
  the editor panels are gone in every replay.
- **BCIN-10870** CONFIRMED 2 of 3: Undo stays enabled after "x" on a derived metric (the attribute control holds 3 of 3).

Limits of that evidence: both are known Will Not Fix defects, not new ones; the 10869 symptom (panels gone) was seen
by the replay's OK step, not by Bombadil, which then blocked the error dialog's OK; 10870 came from F5, not from its
catalog fixture; 10868, 10888 and the delayed form of 10935 were out of reach (no network seams, no Close path inside
the boundary). Every other violation class stayed a lead (0 of 3, or not replayed).

## Decision

1. **The lane is un-parked** as a separate exploration lane: fixture-driven Bombadil runs on a dedicated non-shared
   account, report-mode and grid-mode applications, the catalog's fixtures, with model rules and product oracles as
   properties.
2. **It does not join qa-test-run yet.** It runs beside the plan (ADR 0059: it widens scope beyond the plan). Joining
   qa-test-run as an optional stage needs its own spec (run artifacts, `validate-run`, cost accounting) and a measured
   rate of *new* confirmed findings from the nightly rotation (integration-plan T3.7).
3. **Every finding goes through the replay gate** (`pbt/replay-window.mjs`, 2 of 3 valid fresh sessions). A confirmed
   finding is a defect *candidate* for human triage, and a new plan lens or BG row; nothing is filed or sent to
   developers automatically. Unconfirmed violations stay leads. A confirmation may rest on a shortened replay only
   when the shortening is mechanical (owner, 2026-11-26): `replay-window.mjs --reduce` takes a subsequence of the
   recorded run window (pre-pass, then ddmin), gates it with a control, and labels it CONFIRMED (auto-reduced);
   hand-built windows never carry a CONFIRMED label.
4. **The ADR 0057 hard rules stay**, extended by the backtest practice: credentials only in `.env` (never argv, custom
   action arguments, logs or traces); copied fixtures only, never Save or Save As; `--allow-url` boundary; destructive
   and account-changing controls blocked, also for feature-target clicks (the element actually on top is checked); one
   live session per lane; log out after every run; lane inventory diff and a password scan per batch. Network seams act
   only on the lane page's own requests (in-page interception); no crafted server requests.
5. **The error dialog's OK may be pressed** when it stays inside the boundary (owner, 2026-11-26), so panel-loss
   properties are checked in the run, not only in the replay.

## Revisit when

After the first four weeks of the T3.7 rotation: if it yields no *new* replay-confirmed finding, close the lane and
keep the fixtures and the replay tool for manual runs (ADR 0059's fallback). If it yields new confirmed findings at a
cost the scorecard shows to be acceptable, write the qa-test-run integration spec.

## Consequences

- ADR 0057 is superseded by this ADR.
- integration-plan T3.3 continues (network seams for 10868/10888/10935, INV_ASK, CLICK_DROPPED, the Close path),
  then T3.7 (nightly rotation over fixtures and neighbouring surfaces, findings per week and replay rate on the
  scorecard).
- The dedicated lane, `APP_FORMAL_BACKTEST_ReportMode` and the fixtures stay in place
  ([infra/README.md](../plans/2026-11-25-formal-integration/infra/README.md)).
