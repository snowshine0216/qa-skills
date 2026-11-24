# Handoff: formal coverage for qa-test-plan / qa-test-run (Phase 0 done)

Superseded by [2026-11-24-formal-coverage-base-model.md](2026-11-24-formal-coverage-base-model.md).

## Active work

- Goal and accepted scope: find out whether TLA+ behavior models (plan time) and Bombadil property
  exploration (run time) improve QA coverage for `skills/qa-test-plan` and `skills/qa-test-run`. The plan
  was accepted 2026-11-23 with D1–D4: install the tools with mise; use `tec-l-1183620` with a copied report;
  backtest on BCIN-152 → BCFR-6858; model only stateful features.
- Spec and ticket links: [plan](../plans/2026-11-23-qa-test-plan-run-formal-coverage.md),
  [Phase 0 results](../plans/2026-11-23-formal-coverage-phase0/results.md),
  [ADR 0056](../adr/0056-feature-behavior-models-not-adopted.md) and
  [ADR 0057](../adr/0057-property-exploration-lane-pending.md) (both Proposed). No GitHub issue.
- Integration branch and current commit: merged to `main`. Find the PR with
  `gh pr list --state merged --search "formal-coverage"`.
- Ready, active, and blocked tickets with owners: Phase 1 (behavior-model step) and Phase 2 (property
  lane) are both **blocked on owner decisions D5 and D6**. No ticket is active.
- Active owned worktrees: none needed. The work was done in the
  `worktree-glimmering-wondering-thompson` Claude worktree, which can be removed.

## Evidence and decisions

- Completed requirements:
  - T0.1: a blind subagent built a TLA+ model of BCIN-152 from pre-escape sources (7 states, 23 arrows, 416
    TLC states). It found real requirement gaps, but it has no template-edit action, so it cannot reach the
    BCFR-6858 path. The kill criterion was met. 9 of the 23 arrows have no r1 case.
  - T0.2: Bombadil v0.8.0 explored a copied Library report for 10 minutes (6,348 states, ~3,600 actions).
    It stayed in bounds and created or saved nothing. One user-visible error (`Expected drag drop context`
    after Report Limits ⊕ while the Drill Map Editor opens) diverged on 3/3 `--reproduce` runs, so it is a
    lead, not a defect.
  - Password scan of 35 kept files and decoded traces: 0 hits.
  - `npx vitest run lib/tests/noBridgeSelector.test.mjs` passed (docs-only change).
- Review findings: none run (docs-only change).
- Decisions accepted: D1–D4 (above). Lean is rejected (ADR 0056). Credentials must never go on argv or as
  Bombadil custom-action arguments, because both are printed to the log and trace.
- Known gaps and open questions:
  - **D5:** accept ADR 0056 (no behavior-model step)? Recommended: yes.
  - **D6:** accept ADR 0057 (no property lane for now; measure on two or three more surfaces first)?
    Recommended: yes.
  - Should the unreproduced drag-drop lead go to developers?
  - The arrow-coverage table was judged from r1 case titles only.

## Resume

- Remaining work in dependency order:
  1. Get D5 and D6 from the owner. Flip each ADR's status to Accepted or Rejected and record the outcome in the plan.
  2. If D6 goes ahead with measurement: rerun the Phase 0 spec unattended on two or three other reports or
     builds, triage each violation, and apply the 2-of-3 human-paced replay gate.
  3. Build Phase 2 (T2.1–T2.5 in the plan) only after a finding passes that gate.
  4. If modeling is ever retried: write a shared base model of the report working instance first, then run a
     blind backtest on a different escaped defect.
- Environment and account facts (names only):
  - Library URL: `QA_ENV_TEC_L_1183620_LIBRARY_URL`. Project: MicroStrategy Tutorial `B7CA92F04B9FAE8D941C3E9B7E0CD754`.
  - Lane account: `QA_LANE_1_USER` / `QA_LANE_1_PASS`. It passed `bin/strategy-test-account-gate`.
  - Spike copy: `RPT_BOMBADIL_SPIKE_20261123` (`53005F18DD405C6586933FAE9CEABB86`) in that account's My Reports.
    It was also added to the account's Library and Favorites.
  - Tools on the owner's machine: mise, the mise JDK, `~/.claude/skills/statechart`. The Bombadil binary was
    in a session scratchpad and is gone; reinstall it per README → Setup.
  - Raw traces, logs and the blind inputs (the Jira excerpt names a customer, so they are not committed):
    `<main-root>/output/qa-formal-spike/2026-11-23/`.
- Exact next command or action: ask the owner for D5 and D6. To rerun exploration, put `bombadil` on PATH,
  then:

  ```bash
  cd docs/plans/2026-11-23-formal-coverage-phase0/t02-bombadil
  ENV_FILE=<main-root>/.env CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    node cdp-login.mjs 9333 /tmp/bombadil-profile "<Library URL>/app/<project>/<report id>"
  bombadil browser test-external --remote-debugger http://127.0.0.1:9333 --time-limit=10m \
    --instrument-javascript inline --allow-url "<report URL>*" --output-path run.bin \
    "<report URL>" spec.ts
  ```

  Afterwards, kill the Chrome started by `cdp-login.mjs` (its pid is in `/tmp/bombadil-profile.pid`) and delete the profile folder.
