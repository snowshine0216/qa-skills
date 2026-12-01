# OCU-Sanity-Test

Deterministic end-to-end MicroStrategy sanity test driven by `agent-browser`. AI engages only on
failure (classify script-bug vs product-issue; self-heal selector drift).

## Setup
1. `cp .env.example .env` and fill the 3 URLs + 2 account credential sets.
   - `OCU_AUTH_MODE` picks the Library/BI Web login: `form` (default) waits for the complete
     login controls before typing `OCU_USER`/`OCU_PASSWORD`, then waits for the fully rendered
     Library home; `oidc` opens a headed browser for the operator to complete the
     identity-provider login by hand (no `OCU_PASSWORD` needed). Mobile Server (Part 4) always
     uses `OCU_MOBILE_USER`/`OCU_MOBILE_PASSWORD` regardless of mode.
   - A blank password fails preflight — an empty value reads as "not filled in". If the account
     genuinely has none (e.g. a stock `administrator`), set `OCU_ALLOW_EMPTY_PASSWORD=1` to say so
     deliberately.
2. Ensure `agent-browser` is on PATH and `strategy-test` knowledge is available.

## Run
`bash scripts/run.sh`  (or invoke the `ocu-sanity-test` skill)

- Exit 0 → `output/ocu-sanity-test/<runId>/report.md` (pass/fail matrix + screenshot evidence).
- Exit 2 → a step failed; the skill orchestrator runs the self-heal loop.
- Exit 1 → missing run inputs (the error lists them).

For the tec-l-1265449 validation environment, use:
- `LIBRARY_URL=https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/app`
- `OCU_USER=aexpm`
- `OCU_WEB_PROJECT=Platform Analysis` (the live picker displays this as `Platform Analytics`)
- `AGENT_BROWSER_IGNORE_HTTPS_ERRORS=1` — labs hosts serve a self-signed cert, and Chrome
  otherwise blocks the Library behind an interstitial before the first step can run.
- keep passwords in the local gitignored `.env`, not in committed files.

Created Library dashboard/report objects are saved under `My Reports`.

To validate Catch Error traffic, set `CATCH_ERROR_DETECT=1` or pass
`--CatchErrorDetect --p5-dashboard-url <dashboard-url>`. This appends P5
`UnpublishCubeError`, opens the supplied dashboard, waits for the server-error dialog, then
checks 5s later for `POST /api/autoExpert/intake`. The report includes detection status for
P1, P2, and P5; P1/P2 are informational and P5 is required.

## Resume after a heal
`bash scripts/run.sh --resume --run-id <runId> --part <part> --from-step <stepId>`

## Journey
Default run: Part 1 Library dashboard · Part 2 Library report · Part 3 BI Web verify · Part 4
Mobile Server.
With `CatchErrorDetect` on, Part 5 `UnpublishCubeError` is also executed.
Object names are suffixed per run (`D01_Lizhu_<runid>`) and cleaned up at the end.

## Dev
- Tests: `npm run test:vitest` (pure lib + boundary-mocked runner + preflight smoke).
  The suite prints `[OIDC] Complete the login in the browser window … up to 300s` from a
  mocked handler; it is not waiting on a real login. If a large vitest batch stalls, split it
  rather than chasing that line.
- Handlers are live-verified (Task 14 in the plan), not unit-tested.
