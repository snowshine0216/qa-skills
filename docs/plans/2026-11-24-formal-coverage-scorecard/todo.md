# Todo: formal coverage, measured and scalable

- [x] S1 registry core (base-registry) f1aa16661
- [x] S2 move base + resolve by EXTENDS + freeze surface/contract (base-registry) 1060eabe0 (TLC identical before/after)
- [x] S3 backlog + loop docs + adding a surface + links (base-registry) 06885545a; BG-14, BG-15 added
- [x] S4 TLC run.json (formal-records) cd7a969ab
- [x] S5 coverage.json + Results table (formal-records) 72cdb9ee9
- [x] S6 pbt-summary + D6 import (formal-records) 7fbf6efaa, f6038ffae. Open: onset counts 7/12 (M2/M3) vs results.md 6/8; B3 alone cannot pass able-to-fail (INV_DE_CONSUME always true)
- [x] S7 stage CLI + step list + SKILL.md (plan-stage-trace) b4c87e7f1; layering fix (skill entry scripts/stage.mjs)
- [x] S8 run-cost config + step view (plan-stage-trace) 6579568a2
- [x] Specs: r6-pilot, scorecard-formal-tab (approved 2026-11-24)
- [x] r6-pilot run (BCIN-6386-formal + one Bombadil run): counted run 2026-11-25T03:16Z, verdict lead, replay 0/3 valid (gate not completed); INV_GONE_STAYS_GONE not effectively checked (r6-results.md §5). Open: 10-minute rerun with r6-pbt/spec.ts once Bombadil can reach the chip "x"
- [x] scorecard-formal-tab on fixtures (Playwright desktop + mobile, light + dark: output/playwright/formal-tab/fixtures/)
- [x] scorecard-formal-tab verified on pilot data (Playwright desktop + mobile, light + dark: output/playwright/formal-tab/pilot/)
- [x] Review personas (code-reviewer, security-auditor, test-engineer): 12 findings fixed, bfa9b5f0e..cea59f813
- [x] r6-results.md written (owner judgement line blank)
- [ ] Owner: run TC-25 by hand (Workstation desktop client); fill the r6-results judgement line
- [ ] PR (when the owner asks)
