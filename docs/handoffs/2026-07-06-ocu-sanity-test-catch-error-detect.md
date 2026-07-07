# Handoff: ocu-sanity-test CatchErrorDetect refinement

Date: 2026-07-06

## Context

The current workspace is `/Users/lizhu/.codex/worktrees/bb63/qa-skills`, currently on detached `HEAD`.

The user is refining `skills/ocu-sanity-test` for a MicroStrategy Library/BI Web/Mobile sanity workflow. The requested validation environment is:

- Library URL: `https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/app`
- User: `aexpm`
- Project input: `Platform Analysis`

Do not write or repeat passwords in committed files or handoff notes.

## Current Requirements

- Created dashboard/report objects must be saved under `My Reports`.
- The save handler must wait:
  - 5 seconds immediately after clicking the toolbar Save button that opens the SaveAs dialog.
  - 5 seconds at the very beginning of target-folder selection.
- `CatchErrorDetect` is a flag, default OFF.
- When `CatchErrorDetect=OFF`, the default workflow runs P1 + P2 + P3 + P4 and does not run P5.
- When `CatchErrorDetect=ON`, the default workflow runs all 5 parts: P1 + P2 + P3 + P4 + P5.
- P5 is named `UnpublishCubeError`.
- P5 opens a user-supplied dashboard URL whose cube is not published, expects the server error, then checks 5 seconds later for a POST request to `/MicroStrategyLibrary/api/autoExpert/intake`.
- The P5 dashboard URL must be supplied when `CatchErrorDetect=ON`, via env `OCU_P5_DASHBOARD_URL` or CLI `--p5-dashboard-url`.
- Intake detection status should be reported in the final report. P1/P2 detection is informational; P5 detection is required.

## Main Files Changed

- `skills/ocu-sanity-test/scripts/run.mjs`
  - Parses `--CatchErrorDetect`, `--catch-error-detect`, and `--p5-dashboard-url`.
  - Uses P1-P4 as the base part list.
  - Appends P5 only when `CatchErrorDetect` is on and the run is not a resume.
  - Skips `detectCatchErrorIntake` steps when the flag is off.
  - Adds CatchErrorDetect result rows to `report.md`.

- `skills/ocu-sanity-test/scripts/lib/config.mjs`
  - Parses `CatchErrorDetect` / `CATCH_ERROR_DETECT`.
  - Defaults the flag OFF.
  - Requires P5 dashboard URL only when the flag is ON.
  - Derives the `autoExpertIntake` endpoint from `LIBRARY_URL`.

- `skills/ocu-sanity-test/scenarios/part5-unpublish-cube-error.json`
  - New P5 scenario for the unpublished-cube server error.

- `skills/ocu-sanity-test/scripts/lib/handlers/detectCatchErrorIntake.mjs`
  - New handler that waits, reads agent-browser network requests, and detects POST requests to `autoExpert/intake`.
  - Parses both JSON and human-readable network output.
  - Supports informational versus required detection.

- `skills/ocu-sanity-test/scripts/lib/handlers/saveObject.mjs`
  - Saves to the requested folder, including `My Reports`.
  - Waits for the SaveAs folder browser.
  - Waits 5 seconds after toolbar Save opens SaveAs.
  - Waits 5 seconds at the beginning of folder selection.

- `skills/ocu-sanity-test/scenarios/part1-dashboard.json`
  - Saves the dashboard to `My Reports`.
  - Adds informational intake detection step.

- `skills/ocu-sanity-test/scenarios/part2-report.json`
  - Saves the report to `My Reports`.
  - Adds informational intake detection step.

- `skills/ocu-sanity-test/scenarios/part3-web.json`
  - BI Web verification now opens created objects from `My Reports`.

- `skills/ocu-sanity-test/scripts/lib/handlers/selectProject.mjs`
- `skills/ocu-sanity-test/scripts/lib/handlers/biWebOpenObject.mjs`
  - Handle the user-facing project input `Platform Analysis` when the live UI displays `Platform Analytics`.

- `skills/ocu-sanity-test/README.md`, `SKILL.md`, `.env.example`
  - Updated for the validation environment, `My Reports`, `CatchErrorDetect`, and P5 URL input.

## Validation Already Performed

Unit/smoke verification:

```bash
npx vitest run skills/ocu-sanity-test/scripts/test
```

Last observed result:

- 14 test files passed
- 95 tests passed

Focused tests were also run during implementation:

- `saveObject.test.mjs`
- `run.smoke.test.mjs`
- `config.test.mjs`
- `detectCatchErrorIntake.test.mjs`
- `biWebOpenObject.test.mjs`
- `selectProject.test.mjs`

Live validation notes:

- P5-only `CatchErrorDetect=ON` was previously run headed and passed against the supplied unpublished-cube dashboard URL. It detected the POST to `/MicroStrategyLibrary/api/autoExpert/intake`.
- A headed `CatchErrorDetect=OFF` default run reached P4 and failed at `part4-mobile/p4-s01` because the Mobile Server "Connected servers" table did not appear. The user then clarified that the workflow rules should still be:
  - OFF: P1-P4, no P5.
  - ON: P1-P5.
- A later headed run was interrupted by the user and was stopped manually with `kill` plus `agent-browser close --all`.

## Important Gotchas

- Do not remove P4 from the default workflow. The user explicitly corrected this.
- Do not put P5 into the OFF workflow.
- Do not require `OCU_P5_DASHBOARD_URL` unless `CatchErrorDetect` is ON.
- Do not log or commit passwords.
- The repo currently has many uncommitted changes for this work. Run `git status -sb` before continuing.
- The worktree is detached HEAD; decide with the user whether to create a branch before committing.

## Suggested Skills

- `test-driven-development`: use before further code changes in this repo.
- `systematic-debugging`: use for any live browser or workflow failure.
- `verification-before-completion`: use before claiming the skill is complete.
- `playwright-cli` or browser automation skills only if additional live UI validation is requested.

## Recommended Next Steps

1. Review `git status -sb` and the current diff.
2. Re-run `npx vitest run skills/ocu-sanity-test/scripts/test` after any edits.
3. If the user wants live validation, run a headed OFF round and expect P1-P4 only, no P5.
4. If the user wants CatchErrorDetect validation, run with `CatchErrorDetect=ON` and provide `OCU_P5_DASHBOARD_URL`; expect P1-P5 and intake detection in the report.
5. Investigate P4 Mobile only if the user wants that environment issue resolved.
