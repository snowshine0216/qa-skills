Continue the qa-browser-test trace-parity task from
`docs/handoffs/2026-08-01-qa-browser-test-trace-parity.md` and
`docs/2026-08-01-qa-browser-test-trace-parity/PROGRESS.md` in the
`codex/future-work-20260801` worktree. Read both files and the approved plan before acting.

First verify that the BCIN-8194 Library host is reachable. Then run a fresh post-fix
BCIN-8194 pilot with explicit `--run-id BCIN-8194`, `QA_BROWSER_LANES=1`, and
`--scenario priority:P0`. Preserve source planner artifacts, do not dispatch P1/P2, and
resolve the invalid source execution contract only through a regenerated planner contract
or the documented hash-preserving run-local normalization. Never print credentials.

Finish all browser P0 units and close the five mobile manual gates only with attributed real
evidence or a user-confirmed blocked/unsupported verdict. Run:

`node skills/qa-browser-test/scripts/verifyPilotTrace.mjs --feature BCIN-8194 --scenario priority:P0 --dashboard-url http://localhost:4317`

The task is complete only when that command exits 0 and a fresh evidence bundle contains
`dashboard-api.json`, `traceability-matrix.json`, dashboard screenshots, and
`pilot-obstacles.md`. Update the progress ledger and handoff with the exact result.
