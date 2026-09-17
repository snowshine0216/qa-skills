---
name: ocu-sanity-test
disable-model-invocation: true
description: Deterministic end-to-end MicroStrategy sanity test (Library dashboard + report, BI Web, Mobile Server). Runs AI-free via agent-browser; AI engages only on failure to classify script-bug vs product-issue and self-heal selector drift.
command: bash skills/ocu-sanity-test/scripts/run.sh
allowed-tools: Bash, Read, Edit, Agent, Write
---

# OCU-Sanity-Test

Runs the 4-part MicroStrategy journey as a deterministic script. The happy path uses **no AI**.

## Required run inputs (remind the user every run)

Before running, confirm these are set (skill-local `.env` or exported):
- **URLs:** `LIBRARY_URL`, `WEB_URL`, `MOBILE_URL`
- **Login mode:** `OCU_AUTH_MODE` — `form` (default) waits for the complete username, password,
  and submit controls before typing `OCU_USER`/`OCU_PASSWORD`, then waits for the fully rendered
  Library home; `oidc` runs a headed browser where the operator completes the
  identity-provider login by hand (no password typed by the script, so `OCU_PASSWORD` is not
  required for Library/BI Web).
- **Primary account (Parts 1-3):** `OCU_USER`, `OCU_PASSWORD` (`OCU_PASSWORD` not needed in `oidc` mode)
- **Mobile account (Part 4):** `OCU_MOBILE_USER`, `OCU_MOBILE_PASSWORD` (Mobile Server uses HTTP
  Basic auth, not OIDC, so these are always required when Part 4 runs)
- **Passwordless accounts:** an empty `OCU_PASSWORD`/`OCU_MOBILE_PASSWORD` fails preflight — a blank
  value reads as "not filled in". If the account genuinely has none (e.g. a stock `administrator`),
  set `OCU_ALLOW_EMPTY_PASSWORD=1` to declare that deliberately.
- **Self-signed certs:** labs hosts (e.g. `*.labs.microstrategy.com`) serve an untrusted cert and
  Chrome blocks the Library behind an interstitial. Set `AGENT_BROWSER_IGNORE_HTTPS_ERRORS=1`.
- **Optional flag:** `CATCH_ERROR_DETECT=1` or `--CatchErrorDetect` appends P5
  `UnpublishCubeError`, requires `OCU_P5_DASHBOARD_URL` or `--p5-dashboard-url`, and reports
  intake detection for P1/P2/P5. P1/P2 are informational; P5 must capture
  `POST /api/autoExpert/intake`.

If any are missing, `run.sh` exits with a reminder listing them — relay it and ask the user.

## Run

1. Run `bash skills/ocu-sanity-test/scripts/run.sh`.
   - For tec-l-1265449 validation, set `LIBRARY_URL` to
     `https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/app` and `OCU_USER=aexpm`
     in the local `.env`; set `OCU_WEB_PROJECT=Platform Analysis` (the live picker displays
     `Platform Analytics`); keep the password only in `.env`.
   - When `CatchErrorDetect` is on, also provide `OCU_P5_DASHBOARD_URL` or
     `--p5-dashboard-url <dashboard-url>`.
2. **Exit 0** → all steps passed. Read `output/ocu-sanity-test/<runId>/report.md` and present the
   pass/fail matrix + screenshot evidence index. Remind the user to eyeball the narrative/data
   screenshots (quality is not judged in-script).
3. **Exit 2** → a step failed. Enter the self-heal loop below.
4. **Exit 1** → preflight/config error. Relay the reminder; do not proceed.

## Self-heal loop (AI engages ONLY here)

On exit 2:
1. Read the newest `output/ocu-sanity-test/<runId>/failure-*.json`.
2. Invoke the `ocu-failure-analyst` subagent with that file's contents + the failing manifest step.
   It returns `{ verdict, reasoning, patch? }`.
3. Act on the verdict:
   - **SCRIPT_BUG + declarative step**: apply the returned `patch` to the manifest JSON (Edit the
     `target`/`wait`), append the change to `output/.../heal-log.md`, then resume:
     `bash skills/ocu-sanity-test/scripts/run.sh --resume --run-id <runId> --part <part> --from-step <stepId>`.
     Max **3** heal attempts per step; if still failing, stop and report.
   - **SCRIPT_BUG + custom handler**: present the proposed code fix; **do not auto-apply**. Stop.
   - **PRODUCT_ISSUE**: stop. Summarize the verdict + evidence (screenshot path, console) for the user.
   - **ENVIRONMENT**: stop. Tell the user what to check (URL/cred/data/network).
4. Never edit handler `.mjs` code automatically. Never relax an assert to force a pass.

## Telemetry

After the run, fire the repo telemetry epilogue with skill name `ocu-sanity-test`.
