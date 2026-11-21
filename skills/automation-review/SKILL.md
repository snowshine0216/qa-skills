---
name: automation-review
disable-model-invocation: true
description: Review a Jenkins view's failed WDIO jobs into a qa-review/v1 report (rules, then judge and synth agents) with resumable runs. Human-invoked only.
command: bash skills/automation-review/scripts/run.sh
---

# automation-review

`run` snapshots the profile's Jenkins views, fetches the consoles of failed, unstable and aborted
jobs, extracts one Case per failed TC, decides what the rule pack can, and hands the rest to the
`automation-review-judge` agent. `resume` validates the judge outputs, applies the guardrails,
asks the `automation-review-synth` agent for pattern notes, renders `report.html`, copies it to the
publish folder, then hands off: one packet per eligible case and target under `handoff/` and a
`handoff/QUEUE.md` (state `handed-off`). `hand` then sends the QA-Test packets to the
`automation-review-hand` agent for a real-browser check, and `hand-resume` records the verdicts and
re-renders (state `re-rendered`). The script never runs an agent: it prints `SPAWN_MANIFEST:` and stops. It never sends, files or fixes anything.
Human-invoked only: `/automation-review [<verb> <args>]` (Codex `$automation-review`); with no arguments run `status` per profile and ask. Interactively: `run --profile <id>` → dispatch each manifest and run `RESUME:` until `handed-off` → optional `hand` / `hand-resume`; `approve` only on the owner's word (filing and draft PRs happen on the next scheduled fire; an agent session never starts `scheduled.sh`).

## Commands

```bash
bash skills/automation-review/scripts/run.sh run --profile reporteditor|afternoon [--date YYYY-MM-DD] [--dry-run] [--no-judge]
bash skills/automation-review/scripts/run.sh resume --run <run folder> [--finalize]
bash skills/automation-review/scripts/run.sh hand --run <run folder>                 # hand check of a handed-off run
bash skills/automation-review/scripts/run.sh hand-resume --run <run folder> [--finalize]
bash skills/automation-review/scripts/run.sh status [--profile <id>] | list [--profile <id>]   # latest run + next step | runs
bash skills/automation-review/scripts/run.sh show --case <caseId>      # one case, public view (secrets removed)
bash skills/automation-review/scripts/run.sh known list                # registry; other known verbs: owner only (below)
bash skills/automation-review/scripts/run.sh handoff status --run <run folder>   # handoff/QUEUE.md, read-only
bash skills/automation-review/scripts/run.sh approve --run <run folder> --case <caseId> --for diagnose|jira|hand-action|fix --note "<owner words>" [--cluster]   # owner only (below)
bash skills/automation-review/scripts/run.sh outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --when YYYY-MM-DD [--jira KEY] [--note "<words>"]   # gated (below)
bash skills/automation-review/scripts/run.sh outcome list [--tc <tcId>]   # outcomes.jsonl, read-only
bash skills/automation-review/scripts/run.sh file --run <run folder> --case <caseId>   # session C: one approved ticket (below)
bash skills/automation-review/scripts/run.sh fix-record --run <run folder> --case <caseId> (--pr <url> --plan <fix_plan.json> [--ci-build <url>] | --status proposal-only|failed --reason "<words>" [--plan <fix_plan.json>] | --check)   # session D (below)
bash skills/automation-review/scripts/run.sh schedule status --profile <id> | schedule set --profile <id> [--days mon,wed,fri] [--at HH:MM] [--enable|--disable] [--by cli|scorecard] | schedule due --profile <id> [--force]   # runs on the enabled weekdays at the settings time (default Mon / Wed / Fri), fired by the Grok bot; `status` = settings, trigger, last fire, next slot; `due` = the gate (read-only JSON)
bash skills/automation-review/scripts/run.sh --self-test               # materialized run on fixtures in a temp root
```

- `--no-judge`: render at once; pending cases show as NOT ASSESSED "pending judgment". `--dry-run`: temp data root, no publish copy.
- `--finalize` (`awaiting-repair` / `awaiting-synthesis`): close an unfinished round without dispatch (missing judge repair
  outputs become NOT ASSESSED (G4); missing synthesis renders "Pattern notes unavailable"). For `hand-resume`: a missing hand output becomes `INCONCLUSIVE (no output)`.
- `resume` continues a run from any stored state (after a crash at `gathered`, `extracted` or `decided-by-rules`, from the saved files; a changed file or rule pack is exit 1, never redone silently). A run at `rendered` is handed off. A `handed-off` run is a no-op.
- Clearance (every run): open calls = earlier unsettled calls ≤ 30 days (this profile's, and Grok's from the scorecard ledger, read-only;
  missing or locked: `GROK_OPEN_CALLS_UNAVAILABLE`). A TC seen passing (its spec ran, not failed) gets one clearance event per open call in `outcomes.jsonl`.
- Hand check: `hand` first needs the run folder under its cwd, where playwright-cli writes (else exit 1 `HAND_ROOT_OUTSIDE_CWD`, nothing written; run it from the primary checkout). One check per cluster, this run's QA-Test packets first, then the oldest open POSSIBLE PROD call (re-resolved with the current resolver from its run's saved sources; unusable → kept, with a warning: SPEC-hand-check F1e), up to `handCheck.maxCases`
  (the rest deferred: `cap`). An unresolved account is `BLOCKED (unresolved account)` at once; a script that opens its object by name from the Library home opens `<baseUrl>app` (F1h); an unresolved open URL is dispatched with a warning (a tool gap if unreachable: `hand-check gap: <field>` in HAND-REPORT); nothing to dispatch → `re-rendered` at once. A dispatched check ends PASS / FAIL PRODUCT / FAIL SCRIPT with evidence in `hand/<slug>/` (`attempt-<n>.png`, `attempt-<n>.json` step logs, `REPRO.md`; else `INCONCLUSIVE (invalid output: missing evidence)`); INCONCLUSIVE only for host unreachable, login rejected, setup failed: <status> (each with its evidence) or unresolved <field>; never BLOCKED. No output / invalid output / a noted browser crash is dispatched once more (`hand/manifest-retry.json`, SPAWN_MANIFEST again, first files in `hand/<slug>/dispatch-1/`); the second result stands (`retryOf`).
- Output: one JSON line (`apiVersion: automation-review/v1`). Exit 0 ok (also "stopped for dispatch"), 1 usage or validation, 2 environment (network, lock held, publish checksum mismatch). Scheduled runs: `bash skills/automation-review/scripts/scheduled.sh <profile> [--force] [--trigger grok-bot|terminal] [--test-seams]` (ADR 0054 and its amendment) is the only place that starts the agent CLI, as the top-level orchestrator only (`lib/tests/agentLauncherPin.test.mjs`). The automation-review Grok bot fires it hourly per profile with `--trigger grok-bot` (instructions: `skills/automation-review/scheduled/grok-bot.md`; SPEC-scheduler "F2"); the weekday slots come from `schedule due`. Inside an agent session exit 2 (with `--trigger grok-bot`, `GROK_SESSION_ID` alone is accepted and every `GROK_*` variable is removed before `claude` starts; Claude and Codex session variables still refuse); per-profile lock (held: skip); `schedule due` (not due / disabled: skip; `--force` overrides); no `claude` on PATH exit 2, never a fallback. Session A: `claude -p` with `schedule.model`, the `schedule.tools.review` rules as `--allowedTools`, `--permission-mode dontAsk`, `--output-format json`, an empty strict MCP config, 90 min: `run` (or the slot's open run) → dispatch → `resume` until `handed-off`. Only then session B (`schedule.tools.hand`, 120 min; `--disallowedTools` Read / Edit of `hand/secrets`): `hand` → dispatch one at a time → `hand-resume` → `re-rendered`. Sessions C and D write, the scheduler acts (SPEC-actions "Clarified in F5"): their agents have no shell (no Bash rule; `--disallowedTools` deny rules in code for `.env`, `hand/secrets`, `cases/`, `handoff/qa-test/*.md`, `node_modules`, `.git`, package files, wdio config and scripts); A and B carry a base deny set (`.env`, `hand/secrets`, `.npmrc`, `~/.config/gh`, `~/.ssh`), and a rule placeholder the session does not fill is a profile error. Session C (SPEC-actions F4; `schedule.tools.file`: `Read` of the profile's runs and the skill, `Edit` of `handoff/jira/*.ticket.json`; 30 min) runs when `schedule due` lists `fileReady` cases (ticket state approved, `handoff.jira` configured, runs of the last 30 days), after A and B or on its own on a fire that is not due, disabled, or whose A / B failed: its agent writes the ticket files, then scheduled.sh runs `run.sh file` for each pre-session case (`scheduled.mjs finish-file`). Session D (SPEC-actions F5, ADR 0055; `schedule.tools.fix`: `Read` of its case's run, worktree and the skills, `Edit` of that worktree's `tests/wdio/specs|pageObjects/**` and of `context/`, the plan and `work/PR.md` under `handoff/fix/<slug>/`) runs after A, B and C, once per `fixReady` case (fix state approved in an `approved-draft` profile, last 30 days, oldest approval first, one per caseKey, at most `handoff.fix.maxPerRun` = 3 per fire): scheduled.sh runs `prepare-fix` (qa-wdio-fix-jobs `worktree --mode approved-draft --case`), the agent session (60 min), then `finish-fix` (`validate` → `candidate` → `local-run` → `publish`, then `fix-record`; its own 90 min, killed → `settle-fix`), with `AUTOMATION_REVIEW_SESSION_CASE` set. A case left without a result is recorded failed and counts as a failure of the fire. Test seams (`AUTOMATION_REVIEW_TEST_*`) only with `--trigger terminal --test-seams`. Prompts: `scheduled/prompts/session-{a,b,c,d}.md`. One validated `schedule-log.jsonl` line per session or skip, with `trigger` (`grok-bot` | `terminal`); a `not-due` fire (and a repeated `disabled` fire of a slot already logged) goes only to `logs/sessions/<profile>-fires.jsonl`, so hourly fires do not bury the slot lines; session JSON in `logs/sessions/`. Exit 0 done or a normal skip, 1 a session failed or stopped short, 2 environment, 124 timed out (process group killed, run left at its last state); `AUTOMATION_REVIEW_SESSION_A_TIMEOUT_S` / `_B_TIMEOUT_S` / `AUTOMATION_REVIEW_SESSION_C_TIMEOUT_S` / `AUTOMATION_REVIEW_SESSION_D_TIMEOUT_S` / `AUTOMATION_REVIEW_SESSION_D_CHAIN_TIMEOUT_S`.

## At `SPAWN_MANIFEST:`

A line `SPAWN_MANIFEST: <path>` is followed by `RESUME: <command>`. Read the manifest. Dispatch
**every** request in it **in parallel** (the hand manifest: one at a time, below), forwarding
`request.dispatch.args.task` verbatim. Each agent writes its own `dispatch.args.output_file`. When
all of them have finished, run the `RESUME:` command exactly as printed.

- **Claude Code:** one Agent call per request, all in one message: `subagent_type` =
  `dispatch.agentName`, `description` = `args.label`, `prompt` = `args.task`.
- **Copilot:** `runSubagent({ agentName: dispatch.agentName, prompt: args.task })` per request.
- **Codex:** the matching project role `.codex/agents/<agentName>.toml`, task forwarded verbatim (`docs/reference/codex-subagent-dispatch.md`).
- **Grok:** `spawn_subagent({ subagent_type: agentName, prompt: task, description: label })`. Pass `model` only for
  `grok-4.5` / `grok-4.6`, and never set thinking effort (`docs/reference/grok-subagent-dispatch.md`).

The manifests come in this order, one per stop:

1. `judgment/manifest.json`: one `automation-review-judge` request per judge cluster.
2. `judgment/repair/manifest.json` (only when a judge output was missing or invalid): one repair
   round for the failing clusters. Anything still invalid after it becomes NOT ASSESSED (G4).
3. `judgment/synth-manifest.json`: one `automation-review-synth` request, for the pattern notes.
4. `judgment/repair/synth-manifest.json` (only when the synth output was missing or invalid): its
   one repair round. Still invalid after it renders "Pattern notes unavailable".
5. `hand/manifest.json` (after `hand`, `"sequential": true`; `hand/manifest-retry.json` after a re-dispatch): dispatch one request at a time and wait for each (one browser session at a time).

`RESUME` after the synth round renders, publishes and hands off (`state: handed-off`). `resume` without any judge output is exit 1
`OUTPUTS_MISSING`: dispatch first; nothing changes. `hand-resume` with a hand output missing is the same (secrets kept for the
dispatch). If the session must end mid-round, run `resume --finalize` (or `hand-resume --finalize`).

## Owner gates

- The output is the report. Never file Jira issues. Never edit, fix or commit the test repo (web-dossier). Never re-run
  Jenkins jobs. A SCRIPT, IMAGE or POSSIBLE PROD call is a recommendation for the owner.
- `known seed|activate|add|retire` change the known-issue registry. Run them only when the owner asks, with the owner's words for `--reason` / `--note`. `known list` is read-only.
- A held profile lock (exit 2 `LOCK_HELD`) means another run is active. Never delete the lock or its holder file.
- Handoff packets are queued, never acted on: qa-test feeds the hand check; diagnose and jira each wait for their own owner Approval; fix follows `handoff.fix.mode` (`plan-only`: plan only; `approved-draft`, both profiles, `maxPerRun` 3: only after `--for fix`, as a draft PR, by session D). Approved fixes (SPEC-actions F5, ADR 0055): `approve --for fix` on a SCRIPT case awaiting approval makes `fix: approved`; in an `approved-draft` profile the next fire's session D (agent writes, scheduler runs qa-wdio-fix-jobs with `--mode approved-draft --case`; locator and interaction-step changes only; assertion and safety-scan-flagged changes stay proposals; validate, scan and three local headless runs must pass; CI rerun on the branch; a draft PR only, never merged or marked ready). `run.sh fix-record --run <run folder> --case <caseId>` records the ending and refuses (exit 1, nothing written) unless the fix state is approved: `--pr <url> --plan <fix_plan.json> [--ci-build <url>]` checks the URL is a github.com web-dossier PR and `gh pr view --json isDraft,url,headRefName` says a draft of `areview/<profile>/<job>-<tc>` (`BAD_PR`, `NOT_DRAFT`, `BAD_BRANCH`, `BAD_PLAN`; gh failing exit 2 `GH_FAILED`), then appends `fix-opened` (settles the case; specs and proposals from the plan), writes `handoff/fix/<slug>.result.json` `{ status: draft-pr, pr, at }` and re-renders (`fix: draft PR #n`); `--status proposal-only|failed --reason "<words>" [--plan]` writes the result file only (with the plan path and its proposals); a success whose outcome append failed still settles the case (`outcome not recorded`); results are read by caseKey across the 30-day window, so every run carrying the call agrees; under a scheduled session another case than `AUTOMATION_REVIEW_SESSION_CASE` is refused (`SESSION_CASE`); `--check` is read-only (exit 0 only for an approved case of an `approved-draft` profile; qa-wdio-fix-jobs `publish` asks it before it pushes). A `failed` or `proposal-only` fix is not retried by the scheduler: approve again.
- Action indicators (SPEC-actions F3): each case's `ticket` / `fix` state, derived at render time from the decision, hand verdict, approvals, outcomes (`jira-linked`, `fix-opened`) and `handoff/<jira|fix>/<slug>.result.json`, shows in the report's Action column (after Hand check), each card's Actions row (`hand/<slug>/REPRO.md`, the approve command to copy) and `review-summary.json` `cases[].actions`.
- Run `approve` only when the owner asks, with the owner's own words as `--note`. `--cluster` covers every case of that cluster
  in the run; otherwise each sibling needs its own. It regenerates the packets and `handoff/QUEUE.md` (keeping `handoff/jira/**`, `handoff/fix/**` action files) and re-renders the report. `--for jira` / `--for fix` need the case's ticket / fix state to be awaiting-approval or failed (fix also proposal-only) (else exit 1 `NOT_APPROVABLE`, naming it); `--cluster` skips siblings in another state. jira / fix approvals are also taken on an awaiting-hand or re-rendered run (recorded and re-rendered; handoff/ not rebuilt).
- `run.sh file --run <run folder> --case <caseId>` (SPEC-actions F4) is session C's verb (a person may run it too). It refuses (exit 1, nothing sent, no result file) unless the case's ticket state is approved and `handoff.jira` has `project` and `issueType` (`JIRA_NOT_CONFIGURED`; no field is guessed). It checks `handoff/jira/<slug>.ticket.json` `{ summary, description, steps, expected, actual, environment, comment }` (agent-written; non-empty, no placeholder, password, secret value, local path, Jira mention or link outside the case's Library / Jenkins / Jira hosts, else `FILE_FAILED`), searches the profile project for an open ticket naming the TC id (`skills/jira-cli/scripts/search-jira.sh`): found → ONE evidence comment (`comment`, run date, REPRO.md line, screenshot names) and the screenshots, nothing else on that ticket (`linked`); else a REST create (`skills/jira-cli/scripts/create-jira.sh`, `POST /rest/api/3/issue`; jira-cli cannot send a version field such as Release) with the profile fields, the description as ADF, labels always with `ai-discovered`, a configured assignee as its account id (`resolve-jira-user.sh`; not exactly one match → `FILE_FAILED`), `handoff.jira.custom` (jira-cli custom field name → fixed value, e.g. `{ "regression": "Yes", "release": "26.12" }`) and, when `handoff.jira.buildNumber` names a custom field (e.g. `build-number`), the case's Library build (`server.libraryVersion`) as that field (unresolved → `FILE_FAILED` before any Jira call). Each custom name is mapped to its field id and datatype through the operator's jira-cli config (`issue.fields.custom` of `JIRA_CONFIG_FILE` or `~/.config/.jira/.config.yml`) and sent as option `{ value }`, version `{ name }`, string or number; an unknown name, another datatype or an unreadable config is `FILE_FAILED` before any Jira call. Screenshots attached by `skills/jira-cli/scripts/attach-jira.sh` (`filed`). Then a `jira-linked` outcome (settles the case), `handoff/jira/<slug>.result.json` `{ status: filed|linked|failed, reason?, at }`, the report re-rendered in place. A failure writes the result only (`ticket: failed`; exit 1 `FILE_FAILED`, 2 `JIRA_FAILED`; a refused create gives Jira's field errors, e.g. `jira issue create failed: customfield_10422: …`; a jira-cli `Error:` line keeps the detail lines after it); approve again to retry. A pending marker (`handoff/jira/<slug>.attempt.json`, written before the Jira write) without a newer result stops the retry (exit 1 `UNSETTLED_ATTEMPT`, the result names the ticket to check); approve again after checking Jira.
- `--for hand-action` (recorded before `hand` runs) unlocks nothing for scripted actions (owner decision C): the hand agent may perform every action in the script's Actions list,
  save, share, delete… included, and never one outside it (that voids the verdict, red notice). It takes this run's caseId or an open POSSIBLE PROD call of an earlier run.
- Run `outcome add` only when the owner (or the person who did the check) reports it, in their words (`--note`). `known add` also records `known-promoted`. Never write the scorecard ledger or `corrections.jsonl`.

## Where outputs live

`<primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/` (`QA_SKILLS_MAIN_ROOT` overrides; a managed clone is never the data root):

- `run.json`: state, phases, warnings. `report.html` and `review-summary.json` (the public RunSummary); a re-rendered page keeps the earlier one in `versions/`.
- `cases/*.json`: full form with secrets. Never share it; use `show --case`.
- `judgment/`: frozen inputs, manifests and agent outputs.
- `handoff/<target>/<slug>.json` + `.md`, `handoff/QUEUE.md`: packets per eligible case and target.
  The JSON is public; only the qa-test markdown holds `user / password` (0600): never share it. `handoff/fix/<slug>/` is session D's qa-wdio-fix-jobs run folder (`context/`, `work/`: plan, scan, local-run logs, PR body); its web-dossier worktree is `output/automation-review/fix-worktrees/<profile>/<tc>/`.
- `hand/`: `manifest.json`, `<slug>.json` (final verdict), `<slug>/` (screenshots, step logs, REPRO.md, setup log, agent output; kept after resume), `hand/HAND-REPORT.md` (Test Bot
  format). `hand/secrets/` (0600) holds the passwords only between `hand` and `hand-resume`; never share or copy it. The agent
  logs in through `scripts/hand-login.sh <secrets file> <ref>`, which types the password (only into an input of type password; another ref is refused, nothing typed), so it never enters a transcript. Custom apps (SPEC-hand-check F1): an id in the spec (`config.libraryAsHomeiOS`) gives the open URL `<baseUrl>app/config/<id>`; an id from `createCustomApp(...)` gives packet `setup` / `cleanup` steps and `hand/<slug>/setup.json`; the agent runs `scripts/hand-setup.sh <secrets file> <setup.json> [--cleanup]` (closed recipes `custom-app.create` / `custom-app.delete`; body from web-dossier's own `getCustomAppBody` at the failing commit), which prints only `{ id, openUrl }` and logs `{ recipe, status, at }` to `hand/<slug>/setup.log.json`.
- `receipts/`: session stamps (start at `run`, end at `handed-off`; `automation-review-hand` for the hand stage). `trace/`: phase records.

Publish copy: `areview-<profile>-<reviewDate>.html` in `AUTOMATION_REVIEW_PUBLISH_DIR`, else the profile's `publish.dir`, else `~/Work/qa-runs/review-html`. Registries: `output/automation-review/registry/known-issues.json`,
`approvals.jsonl` and `outcomes.jsonl` (append-only; an invalid file stops `run` with exit 1), `schedule-settings.jsonl` (`schedule set` appends `by: cli`, or `by: scorecard` from the scorecard Schedule panel; a new `--at` changes only that file), `schedule-log.jsonl` (`scheduled.sh` only: one line per session or skip; not-due fires and session JSON in `output/automation-review/logs/sessions/`). Set `AUTOMATION_REVIEW_QE` for a QE name.

## Telemetry

When the skill finishes, run:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "automation-review" "success" --source "skill-tool" 2>/dev/null || true
```

Use `"error"` if it failed and `"unknown"` if unsure. Use `--source "copilot"` in GitHub Copilot.
