# Todo: RTT verify, Automation review and Automation fix cost per step

Spec `SPEC-verify-areview-cost.md`, plan `plan-verify-areview-cost.md`.

- [x] Owner answers D3 (fix tab), D5 (stamps), D6 (adapt metrics) — 2026-11-22
- [x] Owner approves every decision (D7: proposal-only out of success + reason card; D8: fix.* ids) — 2026-11-22
- [ ] Owner restarts the live server (fixes the $0 RTT verify spend now)
- [x] T0 shared usage + rollup in lib/run-trace/usage
- [x] T1 verify-run rows
- [x] T2 RTT verify tab
- [x] T0b rate table (Opus 5.5 $4/$20, cache read $0.20, 5m/1h writes) verified against reported costs
- [ ] T2b polish (after T10): legacy all-unrecorded sessions show their cost under "steps not recorded", not "(shared)"; Spend tile label "Spend" + "N priced"; outside-run-windows line; mobile screenshot
- [ ] Checkpoint A (scratch 2026-11-22: RTT Spend $63.15 = 554c3eab priced $35.35 + 6c048265 $13.32 + df5ecbea $14.47; 15 runs, every session reconciles; desktop screenshot output/playwright/harness-scorecard/cost-steps-rtt-desktop.png, 0 console errors)
- [x] T3 move Grok-shared helpers
- [x] T4 adapt review metrics (areview.fallback, turnaround.hand-verdict:areview, evidence)
- [x] T5 remove Grok source and Grok-only metrics
- [x] T6 remove schedules
- [x] T7 automation-review file / fix stamps
- [x] T8 scheduled session cost reader
- [x] T9 windowed, priced attribution
- [ ] T10 Automation review tab: Cost by stage
- [x] T11 qa-wdio-fix-jobs capture in both modes
- [x] T7b per-skill stamp files; interactive fix / fix-resume stamps; failed prepare-fix closes window
- [x] T11b qa-wdio-fix-jobs record-pr (direct PR capture); scan --run-dir
- [x] T12 automation-review fix rows
- [ ] T13 automation-fix function, metrics, tab
- [x] T13c direct fix PRs matched from GitHub; ADR 0044 amendment
- [ ] Polish after T13: "matched by GitHub" label on fix episodes (facts.prSource); authorPrs search must skip PRs a fix row claimed
- [ ] T14 docs, answer-key amendment
- [ ] Checkpoint B: real check, three-persona review, fixes, PR
