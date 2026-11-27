# qa-test-explore — live results

## X9 attempt 1 (2026-11-27): stopped at the canary, before any explore run

PR #1286 merged (`e2c97f9b`). The run followed the handoff's X9 steps and stopped at step 2, as the owner's rule
says ("stop at the first unexpected result"). Nothing ran on the exploration account except read-only baseline
calls. No Save, no copy, no run folder.

### Baseline (06:13Z)
- Account gate: `ALLOWED-BYPASS QA_EXPLORE_TEC_L_1183620_LIBRARY (bxu)`: privileges 16 and 61; ADR 0061
  decision 7 reason; `account gate: PASS`.
- `My Reports/QA_EXPLORE_RUNS` (`8D7039709B4203EE03B9A28C94E4E5EA`) is empty.
- F4 original `2077EB09EB4C62C849138E958B2DCC89`: dateModified `2026-11-25T07:39:59.000+0000`, version
  `EE935E219F4B9B0224142B98AAB82A9A`. Unchanged after every canary below.
- bxu has 154 open connections, none of them ours (the account is shared; 58 were seen on 2026-11-26).
- Laptop vs Library server clock (HTTP `Date`): 0–1 s, inside the sweep's 5 s slack.
- REST logout of both the exploration account and the admin returned 204.

### Canary: grid able-to-fail on the formal lane (F4, 90 s)
| Output (`<main>/output/qa-test-explore/X9/`) | Result |
|---|---|
| `canary-grid-F4-20261127T061452Z` | Invalid (operator setup). The profile root did not exist, so `cdp-login.mjs` failed writing `bombadil-t32.pid`. **run.sh then left its headless Chrome running** (no pid file to stop it); it held port 9343 until stopped by pid. |
| `canary-grid-F4-20261127T061529Z` | Refused: port 9343 in use (that orphan). run.sh's guard worked. |
| `canary-grid-F4-20261127T061606Z` | **FAIL**: INV_GONE_STAYS_GONE broke (954 states), INV_RFR_RESETS_UNDO never read. Tracker `xTrusted 24, xSynthetic 7, tracked 32, resets 0, undoChecked 0, undoUnapplied 0`. |
| `canary-grid-F4-20261127T061935Z` (retry after a 60 s lane pause) | **FAIL**, the same: tracker `xTrusted 4, xSynthetic 4, tracked 8, resets 0, undoChecked 0, undoUnapplied 0`. |

Lane safety after each canary: `close-lane-sessions` brought the lane to 0 sessions (one DELETE returned 500, the
recount was still 0); no Chrome on the profile root; port 9343 free; `lane-fixture inventory` identical before and
after; F4 unchanged; password scan 0 hits (lane and admin passwords).

### Reading
- In round 4, r4 and r6 broke both rules. r2 broke only INV_GONE_STAYS_GONE with `undoChecked 0`, and that led
  to the `mayEdit` rule in `tracker.ts`. Two runs in a row with `undoChecked 0` and `undoUnapplied 0` mean a
  removal's pending Undo reading is either never armed or is dropped before the grid shows the removal. The spec
  moved into the report-editor profile (X4) and gained the save fence (X4 B, review F10) since r6. Not yet known
  whether either changed this path.
- The canary did its job: it refused to vouch for the checks.

### Next (offline first)
1. Find why the Undo reading is never taken: replay the two traces' tracker snapshots (`pending`, the click
   after each `x`), and compare the as-run spec (`<out>/spec/`) with the r6 one. Fix it test-first, or show that
   it is the lane's state.
2. `run.sh`: create the profile root, and stop Chrome by its port or profile when the pid file is missing.
   Test-first in `tests/formal_integration_pbt_run.sh`.
3. Then resume X9 from step 2 (canary, `live/canary.sh`), then step 3 (dry run, run). Handoff:
   [2026-11-27-qa-test-explore-x9.md](../../handoffs/2026-11-27-qa-test-explore-x9.md).
