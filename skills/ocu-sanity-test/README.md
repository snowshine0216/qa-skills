# OCU-Sanity-Test

Deterministic end-to-end MicroStrategy sanity test driven by `agent-browser`. AI engages only on
failure (classify script-bug vs product-issue; self-heal selector drift).

## Setup
1. `cp .env.example .env` and fill the 3 URLs + 2 account credential sets.
2. Ensure `agent-browser` is on PATH and `strategy-test` knowledge is available.

## Run
`bash scripts/run.sh`  (or invoke the `ocu-sanity-test` skill)

- Exit 0 → `output/ocu-sanity-test/<runId>/report.md` (pass/fail matrix + screenshot evidence).
- Exit 2 → a step failed; the skill orchestrator runs the self-heal loop.
- Exit 1 → missing run inputs (the error lists them).

## Resume after a heal
`bash scripts/run.sh --resume --run-id <runId> --part <part> --from-step <stepId>`

## Journey
Part 1 Library dashboard · Part 2 Library report · Part 3 BI Web verify · Part 4 Mobile Server.
Object names are suffixed per run (`D01_Lizhu_<runid>`) and cleaned up at the end.

## Dev
- Tests: `npm run test:vitest` (pure lib + boundary-mocked runner + preflight smoke).
- Handlers are live-verified (Task 14 in the plan), not unit-tested.
