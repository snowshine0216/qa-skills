# T37: Spend and cost.* from records (2026-11-27)

Sandbox copy of the primary ledger (taken 2026-11-27 after the T36 collect), `status --from 2026-11-12 --to 2026-11-27`, before (main `d41c3fce5`) and after T37.

| metric | before | T0 (2026-11-26) | after |
|---|---|---|---|
| cost.total:new-feature-test | 543.1560 (17/17) | 536.8535 (16/16) | 543.1560 (11/11) |
| cost.total:automation-fix | 84.3786 (3/6) | 84.3786 (3/6) | 84.3786 (5/11) |
| cost.total:defect-verify | 52.5570 | unavailable | 52.5570 |
| cost.total:automation-review | 47.4658 | 20.7859 | 47.4658 |
| cost.per-run:plan | 11.8964 ($23.79, 2 runs) | same | 10.4304 ($41.72, 4 runs) |
| cost.per-run:run | 99.1259 ($99.13, 1 run) | 123.4085 ($370.23, 3 runs) | 123.4085 ($370.23) |
| cost.per-run:author | 43.7363 ($131.21) | 43.7363 | 43.7363 ($131.21) |
| cost.per-run:fixdirect | NO_ELIGIBLE_SESSIONS | same | 12.0541 ($84.38, 7 runs, cost known 5/9) |
| cost.per-run:verify | 10.5114 | NO_TASK_METRICS | 10.5114 |
| cost.per-success:plan | 11.8964 (2) | same | 20.8608 (2) |
| cost.per-success:author | 65.6045 (2) | same | 43.7363 (3) |
| cost.per-success:run | 33.0420 (3) | 12.7664 (29) | 14.2394 (26) |
| cost.per-success:verify | 1.9466 | NO_TASK_METRICS | 1.9466 |

areview, areviewhand, areviewfile and fixareview are identical before and after.

- **Spend equals T0** apart from the known BCIN-10750 (+6.3024, in the ledger since 2026-11-27). Plan spend now includes BCIN-6386-formal
  (11.6265, `pending` in T0) and BCIN-10750; run is back to T0's 370.2254 (the session path had dropped sessions with a pending finding).
- **Per-success:** the record path divides by every success hit inside the filter (the rule verify and areview already use), not only the
  hits under counted sessions. run 26 vs T0 29 is run.detection units changing since T0 (47 → 43), not T37.
- **Time (open, owner decision):** `time.active-total:new-feature-test` 276,099,847 ms → 484,755,000 ms and `time.active-total:automation-fix`
  25,671,751 → 212,030,000 ms. Records carry `elapsed_seconds` (backfilled attempts: window end − start, wall time), not the AI active
  time a session reported. SPEC-records-only criterion 1 asks for equal time values; T43 needs the owner's call.
- **Next collect:** with every stamp skill adopted, the usage reader writes no session-usage or run-cost rows (stored ones stay, frozen).
  Settle then drops `facts.usage` and `modelSource: usage` from run rows; the Formal tab and Cost by step read frozen run-cost rows;
  featureCost and costSessions still read sessions. **Do not collect on the primary checkout before T38–T40 land.**

Verify: `npx vitest run skills/harness-scorecard lib/tests` → 423 files, 4508 passed, 1 skipped (baseline the same).
