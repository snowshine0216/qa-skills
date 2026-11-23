# Todo: Automation review metric fixes (SPEC-areview-metric-fixes.md)

- [x] S1 coverage + fallback leave out MultiJob parents (R-NA-MULTIJOB); fallback leaves out IMAGE calls (e8969cb37)
- [x] S2 hand index: later run wins between same-day own verdicts (BCIN-9446_02) (c61fbaf1f)
- [x] S3 field-completeness: own conclusive hand verdict is a hit (TC83617) (e8969cb37)
- [x] S4 image-call Needs your input card + pending reason (06af75ab6)
- [x] S5 fix units: PR link, opened/merged dates, why missed; Fix episodes table too (9b8a3a741)
- [x] Pipeline TC units named by TC, job and run (found in the real check)
- [x] Gate, real check on scratch data, screenshots `output/playwright/harness-scorecard/amf-*.png`
- [x] Answer-key amendment (awaiting signature), METRICS-CATALOG rows, handoff
- [x] Code review findings fixed (H1 IMAGE answer field; L1-L5); nits left: `prDays` in two UI files, `imageCallUnits` beside the metric, split test-file names
- [x] Owner signed the amendment and approved push and merge (2026-11-23)
- [ ] Owner: pull `main`, restart the server and collect; answer the 10 IMAGE cards
