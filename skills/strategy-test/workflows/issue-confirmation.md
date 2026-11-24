# Issue confirmation (defect fix verification)

Use this workflow when asked to confirm a defect fix (Ready to Test / validation / issue confirmation). Do **not** start the browser until the case list is approved.

## Goal

Verify the fix against every case implied by the ticket and its linked PR, then return evidence that can be posted with `jira-cli` in the [BCIN-10451 Done shape](../../jira-cli/references/rich-comment.md#done--validation-comment-bcin-10451-shape).

## Before testing (blocking)

1. Read the issue: description, all comments, attachments notes, linked issues, and every linked PR (description, files, and any verification / test matrix in the PR body or review comments).
1a. **Prove the fix is in what you will test** (before asking for approval):

   ```bash
   bash skills/build-inclusion/scripts/run.sh check --key <ISSUE> --pr <PR-URL> [--pr …] \
     --env <SLOT> [--ios-device "<sim>" | --ios-app <path>] --json
   ```

   Every linked PR must be `included`. Ancestry against the deployed commit is the test (`sha`); for mojojs a PR-diff code-token match on the served JS (`fingerprint`) is accepted. Never compare a served file for identity with the merge-SHA file: deployed code is newer. Act on `nextAction`:

   | nextAction | Do |
   |---|---|
   | `VERIFY` | continue to step 2 |
   | `INSTALL_APP` | `bash skills/mobile-app/scripts/run.sh ios-fetch` / `ios-install` (or the `android-*` pair), then re-check |
   | `AWAIT_ENV_UPGRADE` | default: wait for the env's scheduled upgrade and re-check; on-demand only when the owner approves: `build-inclusion upgrade --env <SLOT> --version <ver> --allow-upgrade` (a shared env is down ~10 min) |
   | `WAITING_FOR_BUILD` | no build has the fix yet — report "waiting for build" with the re-check time, not BLOCKED |
   | `CONFIRM_IN_UI` | string-only fix (productstrings): continue to step 2, and add a first case that checks each string in `evidence.changedFiles` in the served UI (new text shown, old text gone). If the old text still shows, the env lacks the bundle: report it as not deployed, not as a failed fix |
   | `UNKNOWN` | report which evidence is missing; that is a real block |

   Credentials come from `QA_LIBRARY_<SLOT>_*` (ask the owner to add missing ticket users) and pass `bin/strategy-test-account-gate`; use `--allow-bypass … --reason` for ticket-named bypass accounts (see SKILL.md *Account gate*).
2. Extract a candidate case list. Prefer explicit tables (for example SE "Verified on … with the fix" matrices). Also pull:
   - original repro steps from the description
   - alternate repros called out in comments
   - positive/negative cases named in the PR (normal vs working-set, same-session re-edit, reopen, cube/subset/XML, locale, etc.)
3. Present the list to the user (or to QA-Orchestrator Bot if it owns the task) **before any UI action**. Each row needs:
   - id (`TC-01` …)
   - short title
   - source (comment author + date, or `PR #NNNN` section)
   - proposed action (`run` / `skip` with reason)
4. Wait for explicit approval of which cases to run. Do not invent skips for SE/PR cases without that approval.
5. Only then open the env and execute the approved `run` cases.

Run folder: every artifact (screenshots, results, notes, raw/PDF evidence) goes in one folder under the **primary checkout's** `output/`, never a managed clone, a scratchpad or a folder under `$HOME`:

- called from `defect-verify`: the `RUN_DIR` its `run.sh start <KEY>` printed (see [defect-verify-receipt](../interaction-skills/defect-verify-receipt.md));
- run on its own: `output/strategy-test/<KEY>/<yyyymmddThhmmZ>-<runtime>/`, with the root resolved by `source lib/run-trace/mainRoot.sh && qa_skills_main_repo_root "$PWD"` (`QA_SKILLS_MAIN_ROOT` overrides it).

## During testing

- Map results 1:1 to the approved list (Pass / Fail / Blocked + observed result).
- Capture screenshots in table order.
- If a new case appears mid-run, add it to the list and ask before treating it as required.

## After testing

Return to the requester:

- approved case list with verdicts and observed results
- env / build / UI path / original report ids / QA copy path
- screenshot paths under the run folder (`<RUN_DIR>/screenshots/`)
- Scope line naming any approved skips

Do **not** post to Jira, transition the ticket, or file follow-up bugs unless the user explicitly asks. When they ask to post Done, Jira Bot / `jira-cli` uses the BCIN-10451 comment shape.
