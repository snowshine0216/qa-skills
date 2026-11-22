# Todo: RTT verify, Automation review and Automation fix cost per step

Spec `SPEC-verify-areview-cost.md`, plan `plan-verify-areview-cost.md`.

- [x] Owner answers D3 (fix tab), D5 (stamps), D6 (adapt metrics) — 2026-11-22
- [x] Owner approves every decision (D7: proposal-only out of success + reason card; D8: fix.* ids) — 2026-11-22
- [ ] Owner restarts the live server (fixes the $0 RTT verify spend now)
- [x] T0 shared usage + rollup in lib/run-trace/usage
- [x] T1 verify-run rows
- [x] T2 RTT verify tab
- [x] T0b rate table (Opus 5.5 $4/$20, cache read $0.20, 5m/1h writes) verified against reported costs
- [x] T2b polish (after T10): legacy all-unrecorded sessions show their cost under "steps not recorded", not "(shared)"; Spend tile label "Spend" + "N priced"; outside-run-windows line; mobile screenshot
- [x] Checkpoint A (scratch 2026-11-22: RTT Spend $63.15 = 554c3eab priced $35.35 + 6c048265 $13.32 + df5ecbea $14.47; 15 runs, every session reconciles; desktop screenshot output/playwright/harness-scorecard/cost-steps-rtt-desktop.png, 0 console errors)
- [x] T3 move Grok-shared helpers
- [x] T4 adapt review metrics (areview.fallback, turnaround.hand-verdict:areview, evidence)
- [x] T5 remove Grok source and Grok-only metrics
- [x] T6 remove schedules
- [x] T7 automation-review file / fix stamps
- [x] T8 scheduled session cost reader
- [x] T9 windowed, priced attribution
- [x] T10 Automation review tab: Cost by stage
- [x] T11 qa-wdio-fix-jobs capture in both modes
- [x] T7b per-skill stamp files; interactive fix / fix-resume stamps; failed prepare-fix closes window
- [x] T11b qa-wdio-fix-jobs record-pr (direct PR capture); scan --run-dir
- [x] T12 automation-review fix rows
- [x] T13 automation-fix function, metrics, tab
- [x] T13c direct fix PRs matched from GitHub; ADR 0044 amendment
- [x] Polish after T13: "matched by GitHub" label on fix episodes (facts.prSource); authorPrs search must skip PRs a fix row claimed
- [x] T14 docs, answer-key amendment (awaiting owner signature)
- [x] T10 Cost by stage + run-cost function totals; T13 Automation fix tab; T15 follow-ups; T2b polish; T5b
- [x] Review: security-auditor (0 Critical/High, 1 Medium, 4 Low), code-reviewer (1 High, 6 Medium, Low/nits), test-engineer (1 High, 4 Medium, Low)
- [x] Review fixes: Fix-A1 (split double count, shared groups, per-function session view, panel key), Fix-B (pricing/readers: multi cost-state, priced cache, unknown 5.x unpriced, capped no-follow transcript reads + cache, model ids), Fix-C (fix PR claims, proposal-only, scheduled D key), Fix-D (reason cleaning, record-pr paths, stamp reads, comments)
- [x] Then (Fix-E): AI time per run from transcript intervals (code-reviewer 6); per-skill cost table from run-cost rows (RTT table shows $63.15 spent vs Spend $48.52)
- [x] Checkpoint B: real check (scratch 2026-11-22 13:43 UTC), three-persona review, fixes; pre-push suites green
- [x] Owner signed the amendment and approved ship (PR + merge) — 2026-11-23
- [ ] Owner: after merge pull main in the primary checkout, restart the server and collect
