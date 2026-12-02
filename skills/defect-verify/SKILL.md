---
name: defect-verify
disable-model-invocation: true
description: Human-invoked verify queue for Ready For Validation defects. Lists the consumption QA owners' defects (--mine for your own), proves the fix is in the test env (build-inclusion), confirms it with strategy-test, and records every step's time, tokens, cost, model and thinking effort. In auto mode (the default) it comments, mentions the QA owner and labels every verdict (pass, failed, blocked, not-testable) without approval. Passed defects stay open for the owner by default, except those assigned to xuyin, which close directly. DEFECT_VERIFY_AUTO_CLOSE=true closes every pass. The notify-owners Teams card is off unless DEFECT_VERIFY_TEAMS_NOTIFY=true. The fallback env is opt-in (DEFECT_VERIFY_FALLBACK=true). Interactive mode (start --mode interactive) requires approval before Jira writes. Pilot mode samples RTT defects (filter 30581) and records testability read-only.
version: 3.9.0
command: bash skills/defect-verify/scripts/run.sh
---

# Defect Verify Skill

Works through the defects waiting for validation. **Run only when a human invokes it** (`/defect-verify`). The agent never starts it on its own. Invoking it is the go-ahead for an [auto-mode](#auto-mode-default) run's Jira writes; an [interactive](#human-gate-interactive-mode-approve-verdict) run writes to Jira only after the human approves each verdict.

## Queue

```bash
bash skills/defect-verify/scripts/run.sh list [--mine] [--json]
```

By default the queue is the QA consumption team's: Ready For Validation defects whose QA Owner or assignee is one of the
consumption QA owners in `lib/qa-owners/consumption.json` (the [filter 30581](https://strategyagile.atlassian.net/issues?filter=30581) roster), oldest update first:

```text
type = Defect AND status = "Ready For Validation" AND ("QA Owner" in (<roster>) OR assignee in (<roster>)) ORDER BY updatedDate ASC
```

`--mine` lists your own queue instead (reporter or assignee is you):

```text
type = Defect AND (assignee = currentUser() OR reporter = currentUser() )AND status = "Ready For Validation" ORDER BY updatedDate ASC
```

Defects labelled `ai-verify-not-testable` are left out of both queues: that verdict is terminal, so they are never
retried. Each row shows key, priority, last update, summary, and any earlier `ai-verify-*` label. Ask the human which defect to take (default: the first), or whether to verify several in [batch mode](#batch-mode). For a sample of the RTT queue, use [pilot mode](#pilot-sampling-mode).

## Run folder and trace (every defect)

All output for one defect goes to **one run folder in the primary checkout**, never a worktree or managed clone, `~/Work`, or a scratchpad:

```bash
bash skills/defect-verify/scripts/run.sh start <KEY> [--mode auto|interactive]   # prints RUN_DIR=<MAIN>/output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>
```

The mode defaults to **auto** and is written to `<RUN_DIR>/mode.json` (`{ mode, at }`); every later verb reads it. Use
`--mode interactive` when the human wants to approve the case list and the verdict. A run folder without `mode.json`
(any run started before 3.4.0) is interactive.

```text
<RUN_DIR>/
  mode.json                 { mode: auto|interactive, at } written by start
  receipts/session-*.json   start/end stamp (the end step prices the session in its window)
  trace.jsonl               step open/close records
  inclusion.json            build-inclusion --json result
  cases.json                approved case list
  screenshots/NN-*.png      browser evidence
  results.md, results.json, notes.md, raw/, pdf/
  comment.json              comment payload posted (or drafted)
  comment-receipt.json      the posted comment's id (written by run.sh comment)
  owner.json                the owner verb's --json output (auto mode; the Teams card names this owner)
  apply.json                apply plan and outcome (awaiting_owner: true for an applied pass left open)
  notify.json               notify-owners outcome { notified, channel, at, reason? }
  cost_report.json, cost_report.md
  metrics/                  qa-task-metrics/v1 records and human-effort.jsonl (see Metrics)
```

Wrap every step below in `step` records. Steps: `read-ticket`, `build-inclusion`, `case-list`, `approve-cases`, `browser-confirm`, `verdict`, `approve-verdict`, `comment`, `apply`.

```bash
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" <step> open
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" <step> close [--status ok|failed|skipped] [--note "<why>"]
```

Shell state may not survive between tool calls: pass the literal `RUN_DIR` printed by `start`. A failed stamp or step record prints a warning and never stops the run.

**Order gate (interactive runs only).** Some steps are refused with exit 2, and nothing is recorded, until a gate step has closed with status `ok`:

- `browser-confirm` waits for `approve-cases`;
- `comment`, `apply` and `apply --confirmed --run-dir` wait for `approve-verdict`.

A refusal means the human gate was skipped. Go back to the gate; never work around it (and never restart the run in auto mode to get past it). An auto-mode run has no gate steps, so nothing is refused. `end` warns about any artifact whose step was never recorded (for example `comment.json` with no `comment` step).

## Verify one defect

1. **Read the ticket** (`read-ticket`) with `jira-cli`: description, every comment, linked issues, and every linked PR. Find the env with `bash skills/defect-verify/scripts/run.sh envs <KEY>`. It lists the repro hosts the ticket names, and for each one the `--env` slot to pass (`ready`), the `QA_ENV_*` keys still missing (`slot-missing`), or why the env is out of scope (`unsupported`, `unknown`). See [references/environments.md](references/environments.md). If the ticket names no env, ask the human for the slot. Logins the ticket names (for example a comment's "login with tqmsuser/ddset"): `bash skills/defect-verify/scripts/run.sh accounts <KEY> [--slot <SLOT>] --save` stores the first as `QA_LIBRARY_<SLOT>_*` in the main `.env` when the slot has none (never overwrites; the password is masked in output). It still has to pass `bin/strategy-test-account-gate`.
2. **Prove the fix is in the env** (`build-inclusion`). Run `build-inclusion check --key <KEY> --pr <url> … --env <SLOT> --json`, save the JSON to `<RUN_DIR>/inclusion.json`, and act on `nextAction` exactly as [strategy-test issue-confirmation](../strategy-test/workflows/issue-confirmation.md) step 1a says:

   | nextAction | Outcome |
   |---|---|
   | `VERIFY` | go to step 3 |
   | `INSTALL_APP` | install with `mobile-app`, re-check |
   | `AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD` | auto mode with `DEFECT_VERIFY_FALLBACK=true`: try the [fallback env](#auto-batch-parallel) first. Otherwise **skip**: no label, no comment. Tell the human the fix is not in the env yet and when to re-check. Never mark it blocked. Do not pass `--allow-upgrade` unless the env owner approved. Still run `end`: it writes a `SKIPPED` record with what the run cost |
   | `CONFIRM_IN_UI` | go to step 3; the case list starts with a case that checks each changed string in the served UI (step 1a of issue-confirmation). Never propose `blocked` for this alone |
   | `UNKNOWN` | propose `blocked` and name the missing evidence. Except **no ready env** (reason `no ready env`: no env row is `ready` and the fallback is off): not attempted, recorded as `NO_ENV`; no comment, no label. Tell the human which `QA_ENV_<SLOT>` keys to configure, and still run `end` |

   Before step 3, decide whether the AI can test this defect at all. A surface strategy-test can never drive (native
   mobile, Workstation desktop, a third-party tool), hardware, or a check that needs human judgement is `not-testable`
   (step 4): skip the browser cases (`browser-confirm` closed `--status skipped`) and go to the verdict.

3. **Confirm the fix** with the `strategy-test` skill, following its [issue-confirmation workflow](../strategy-test/workflows/issue-confirmation.md) with this `RUN_DIR` as its run folder: list the cases (`case-list`, saved to `cases.json`), in an interactive run get the human's approval of the list (`approve-cases`; when the human answers, ask how many minutes the review took and run `node lib/task-metrics/cli/effort.mjs --run-dir "<RUN_DIR>" --skill defect-verify --activity approve-cases --minutes <n>`, then close the step `ok`; an auto-mode run skips `approve-cases`), then run the cases in the browser (`browser-confirm`, screenshots in `<RUN_DIR>/screenshots/`). Use only accounts that pass `bin/strategy-test-account-gate`. Missing credentials stop the run and become a `blocked` proposal.
4. **Propose a verdict** (`verdict`, written to `results.md`) from the evidence:

   | Verdict | Record | Use when | Label | Ticket | Retried? |
   |---|---|---|---|---|---|
   | `pass` | `FIXED` | inclusion is `VERIFY` (or `CONFIRM_IN_UI` and the served-string case passed) and every planned case selected for execution passed | `ai-verify-pass` | stays open by default in auto mode (awaiting the owner), closes with auto-close enabled or after interactive approval | no |
   | `failed` | `NOT_FIXED` | the defect still reproduces | `ai-verify-failed` | stays in Ready For Validation | yes, on the next fix |
   | `blocked` | `BLOCKED` | **the check was attempted and could not run** (credentials, fixture, data, inclusion `UNKNOWN`) after the workarounds were tried | `ai-verify-blocked` | stays in Ready For Validation | yes, once a person unblocks it |
   | `not-testable` | `NOT_TESTABLE` | the AI can never verify it (native mobile, Workstation desktop, a third-party tool, hardware, needs human judgement) | `ai-verify-not-testable` | stays in Ready For Validation, never transitioned | no: the queue hides it |
   | (none) | `SKIPPED` | **not attempted**: the fix is not in the env yet (`AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD`) | none, and no comment | unchanged | yes, automatically |
   | (none) | `NO_ENV` | **not attempted**: no env with the ticket's repro host is configured and the fallback is off (inclusion `UNKNOWN`, reason `no ready env`) | none, and no comment | unchanged | yes, once the env slot is configured |

   BLOCKED and SKIPPED differ: BLOCKED means the check was attempted and could not run; SKIPPED means it was not
   attempted because the fix is not in the env yet; NO_ENV means it was not attempted because no env with the
   ticket's repro host is configured.

   In auto mode `blocked` is a last resort: `results.json` must carry `blocked: { category, reason, workarounds: [...] }`, with `category` (`feature-flag`, `access`, `data`, `env-down`, `inclusion-unknown` or `other`), naming each workaround tried (another `ready` env, the fallback env (when it is on), another account that passes the gate, an inventory object instead of the ticket's, creating the fixture) and why it failed. Without it `comment` and `apply --verdict blocked` are refused (exit 2).

   **Not-testable guard.** A `not-testable` verdict needs `results.json` `not_testable: { category, reason }`. The
   `category` is one of `unsupported-surface`, `needs-hardware`, `needs-human-judgement`, `third-party`, `other`, and
   `reason` is not empty. In auto mode, without it `comment open` and `apply --verdict not-testable` are refused
   (exit 2). The auto-mode comment greets and mentions the QA owner and says why the AI can't test it.

   **Cache-path guard.** When the root cause names a cache (a consumption cache reused in authoring, a report
   cache), the cases must show the cache exists before the step that should hit it: open Workstation web Caches
   (`<env>/MicroStrategyLibrary/apps/workstation/#/caches`) and filter by the object name; no row means no cache.
   A run whose cases passed without a cache entry never exercised the bug path: propose `blocked` (reason: no cache
   entry, with the workarounds tried) or ask the owner to confirm, never `pass`. Cache behaviour in Library:
   `strategy-test` `domain-skills/library/dashboard-caches.md`.

## Auto mode (default)

An auto-mode run (`start` without `--mode`, or `--mode auto`) needs no person between the evidence and Jira:

- There is no `approve-cases` or `approve-verdict` step, and no effort entry to ask for: `human_intervention_minutes`
  stays 0. Do not record the approve steps. `browser-confirm`, `comment` and `apply` are never refused for a missing gate.
- **Every verdict** (pass, failed, blocked, not-testable) gets its comment and then its label. A `pass` leaves the ticket open for the QA owner by default.
- Set `DEFECT_VERIFY_AUTO_CLOSE=true` in the primary checkout's `.env` or in the environment to close passed defects without confirmation. Set it to `false` or leave it unset to have the owner close them.
- **A pass assigned to xuyin closes directly**, whatever `DEFECT_VERIFY_AUTO_CLOSE` says: `apply` reads the defect's assignee and, when it is on the auto-close list (xuyin's Jira account by default; `DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES` replaces the list, empty turns it off), closes it. Such a run has no `awaiting_owner`, so no Teams card is sent for it. If the assignee cannot be read, `apply` warns and leaves the pass open for its owner.
- **Greet and mention the QA owner** in every comment. Before writing it, run:

  ```bash
  bash skills/defect-verify/scripts/run.sh owner <KEY> --json > "<RUN_DIR>/owner.json"   # {"accountId","displayName","email"?,"source":"qa-owner|assignee|none"}
  ```

  It is read-only: the defect's QA Owner field, else its assignee. Open the comment with "Hi <displayName>," and mention
  that account (`to: [accountId]` in the [rich comment](../jira-cli/references/rich-comment.md)). On `source: none` it
  prints a warning: post the comment with no mention (`to: []`) and tell the human the ticket has no QA owner.
- Follow [After approval](#after-approval) for the comment and apply steps. Run
  `apply <KEY> --verdict <v> --run-dir "<RUN_DIR>"` with confirmation implied, then run `end`.
- Several defects: use [Auto batch](#auto-batch-parallel) (parallel Sonnet inclusion checks, then parallel
  verification, the optional tec-l-1183620 fallback, and one comment per ticket per day).
- Before any comment, `run.sh comment-today <KEY>`: one defect-verify comment per ticket per day (see Auto batch
  step 7), and end it with `Posted by defect-verify (AI).`
- A pass left open writes `apply.json` with `awaiting_owner: true`. For a single defect only, after `end`, run
  `bash skills/defect-verify/scripts/run.sh notify-owners "<RUN_DIR>"` to post one Teams card naming the owner (a no-op unless `DEFECT_VERIFY_TEAMS_NOTIFY=true`).
  In a batch, do not run it per defect: Auto batch step 8 is the only call, once for every run folder.
- Run `report` and show the human the verdict, evidence and cost line. For a pass, report whether Jira closed it or it is open for the owner to close. Read the apply outcome and transition from `apply.json`.

## Human gate (interactive mode, `approve-verdict`)

Interactive runs only (`start --mode interactive`). Before any Jira write, run `bash skills/defect-verify/scripts/run.sh report "<RUN_DIR>"` and show the human, in one message: the verdict, the case table with observed results, the build-inclusion result, the screenshots, the draft comment, the cost totals line from the report, and the exact plan:

```bash
bash skills/defect-verify/scripts/run.sh apply <KEY> --verdict pass|failed|blocked|not-testable --run-dir "<RUN_DIR>"
```

That prints the label (and, on pass, the close transition read from the ticket's workflow) and exits **4** without touching Jira. Wait for an explicit approval or a correction. Approval of one defect does not cover the next one.

When the human answers:

1. Ask how many minutes the review took.
2. Run `node lib/task-metrics/cli/effort.mjs --run-dir "<RUN_DIR>" --skill defect-verify --activity approve-verdict --minutes <n>`.
3. Close `approve-verdict` with `--status ok` if they approved, or with `--status failed --note "<correction>"` if they corrected it, then revise and ask again.

## After approval

1. **Comment first** (`comment`).
   1. Run `bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" comment open`. In an interactive run it is refused until `approve-verdict` has closed `ok`.
   2. Post the evidence comment with `jira-cli` using the HTML path, and save the payload as `<RUN_DIR>/comment.json`.
      - Use the Done shape in [rich-comment.md](../jira-cli/references/rich-comment.md#done--validation-comment-bcin-10451-shape). The verdict lozenge reads Pass, Fail, Blocked or Not AI-testable.
      - A failed comment says what still reproduces, a blocked comment says what is missing, and a not-testable comment says why the AI can't test it.
      - In an interactive run failed and blocked comments may have no mentions (`to: []`). An auto-mode comment greets and mentions the QA owner for every verdict (see [Auto mode](#auto-mode-default)).
   3. Record the posted comment:

      ```bash
      bash skills/defect-verify/scripts/run.sh comment <KEY> --run-dir "<RUN_DIR>" --posted <commentId> --payload "<RUN_DIR>/comment.json"
      ```

      This writes `comment-receipt.json` and closes the step. It makes no Jira call.

   If the comment fails, close the step with `step "<RUN_DIR>" comment close --status failed --note "<why>"`, stop, and do not apply the label.

   Alternative for a plain ADF payload (`{"body": <ADF>}`): `run.sh comment <KEY> --run-dir "<RUN_DIR>" --payload <file>` posts through jira-cli `comment-jira.sh` and records its own step. `--dry-run` sends nothing. Exit 3 means stop.
2. **Then apply:**

   ```bash
   bash skills/defect-verify/scripts/run.sh apply <KEY> --verdict pass|failed|blocked|not-testable --run-dir "<RUN_DIR>" --confirmed
   ```

   (`--confirmed` is implied in an auto-mode run.)

   A passed defect closes after interactive approval or when auto-close is enabled in auto mode. For a closure, `apply` looks up the transition to Done (`DEFECT_VERIFY_CLOSE_TRANSITION` overrides the name), adds the label, then moves the ticket. An ambiguous or missing transition, a Jira error, or a timeout exits 3. Report the error and use Jira's workflow to resolve any transition ambiguity. `apply` records its own step.
3. **End the run:**

   ```bash
   bash skills/defect-verify/scripts/run.sh end "<RUN_DIR>"
   ```

   This closes any step left open (as failed), writes the end stamp and `cost_report.json` / `cost_report.md`, and writes the task metrics (see Metrics). Tell the human the totals line, and pass on any warnings it prints about missing steps.
4. Offer the next defect in the queue.

## Batch mode

When the human asks to verify several (or all) defects (the default queue is the consumption QA owners'; see [Queue](#queue)). An auto-mode batch follows [Auto batch](#auto-batch-parallel) instead of steps 2 and 4.

1. `start` one run folder per defect (the same mode for all of them), and record `batch-dispatch` in the first one while you dispatch.
2. Read every ticket and run build-inclusion for each. Record `read-ticket` and `build-inclusion` in **that defect's** run folder.
3. Interactive runs: present **all case lists in one message** for one approval (auto-mode runs skip this step). When the human answers:
   - record `approve-cases` open and close (`--status ok`) in **every** run folder, or that defect's `browser-confirm` is refused;
   - ask how many minutes the review took, and record it once, in the first run folder: `node lib/task-metrics/cli/effort.mjs --run-dir "<FIRST_RUN_DIR>" --skill defect-verify --activity approve-cases --round batch --minutes <n>`.
4. Plan, then confirm. First dispatch **one `defect-verify-planner` agent per defect, in parallel** (Opus, effort medium, pinned in its `.agent.md`); each writes that run's `cases.json` (`case-list`) and runs no browser:

   ```text
   Agent({ subagent_type: "defect-verify-planner", description: "<KEY> case-list",
           prompt: "DEFECT_VERIFY_STAGE=case-list\nKEY=<KEY>\nRUN_DIR=<RUN_DIR>\nREPO=<repo root>" })
   ```

   Interactive runs approve the case lists here (step 3 above). Then dispatch **one `defect-verify-browser` agent per defect, in parallel** (Sonnet, effort high, pinned in its `.agent.md`). Each prompt names its own `RUN_DIR`, which attributes its cost to that defect, and starts with `DEFECT_VERIFY_STAGE=browser-confirm`, which prices it on that step:

   ```text
   Agent({ subagent_type: "defect-verify-browser", description: "<KEY> browser-confirm",
           prompt: "DEFECT_VERIFY_STAGE=browser-confirm\nKEY=<KEY>\nRUN_DIR=<RUN_DIR>\nREPO=<repo root>" })
   ```

   (Copilot: `runSubagent({ agentName: "defect-verify-planner" | "defect-verify-browser", … })`; Codex: the roles of the same names.) The agent
   runs `browser-confirm open`/`close` itself, writes `results.md` / `results.json`, and proposes the verdict. It never
   comments or applies.

5. Interactive runs: approve each verdict **separately**: one human gate per defect before its comment and `apply`, as above, with that defect's own `approve-verdict` step and effort entry. Auto-mode runs comment (mentioning each defect's own QA owner) and apply each defect without a gate.
6. `end` every run folder. Each run record holds only its own share of the session, and the rest goes to one `verify_batch` record in the first run folder.

## Auto batch (parallel)

The auto-mode way to work the whole queue. Nothing in it waits for the human; the human sees the results at the end.

1. **Queue and run folders.** `run.sh list --json`, then `start <KEY>` for every key (auto is the default). Open
   `batch-dispatch` in the first run folder.
2. **Read and check inclusion in parallel, on Sonnet.** Dispatch one `defect-verify-inclusion` agent per defect,
   **all in one message** so they run at the same time, then close `batch-dispatch`:

   ```text
   Agent({ subagent_type: "defect-verify-inclusion", description: "<KEY> inclusion",
           prompt: "DEFECT_VERIFY_STAGE=build-inclusion\nKEY=<KEY>\nRUN_DIR=<RUN_DIR>\nREPO=<repo root>" })
   ```

   Before dispatching, read the toggle once: `bash skills/defect-verify/scripts/run.sh fallback --json` prints
   `{ "enabled": …, "slot": … }` from the env and `.env`, the same way triage reads it. Add the line
   `\nFALLBACK_SLOT=<slot>` (its `slot`, default `TEC_L_1183620`) only when `enabled` is true
   (`DEFECT_VERIFY_FALLBACK=true`). Without it the agent never substitutes a fallback slot: a ticket with no `ready` env gets `UNKNOWN` with reason `no ready env`, recorded as `NO_ENV` (step 6).

   (Claude Code: `subagent_type: "defect-verify-inclusion"`; Copilot: `runSubagent({ agentName: "defect-verify-inclusion", … })`;
   Codex: the `defect-verify-inclusion` role.) The agent's model is `sonnet`, pinned in its `.agent.md`. Each one writes
   `ticket.json` and `inclusion.json` and records its own `read-ticket` and `build-inclusion` steps in its `RUN_DIR`.
   The `DEFECT_VERIFY_STAGE=build-inclusion` line prices its usage on that step, not on `browser-confirm`. Never read
   tickets or run build-inclusion one by one in the main thread.
3. **Triage.** `bash skills/defect-verify/scripts/run.sh triage <RUN_DIR> <RUN_DIR> … --json` buckets every run:
   `verify` (VERIFY, CONFIRM_IN_UI), `fallback` (waiting on a non-fallback env, only while the fallback is on),
   `wait`, `install`, `unknown`. Its JSON reports `fallbackEnabled`.
4. **Verify the `verify` bucket at once, without asking.** One `defect-verify-planner` agent per defect (all in one
   message), then one `defect-verify-browser` agent per defect (all in one message), dispatched as in
   [Batch mode](#batch-mode) step 4. The planner writes `cases.json` (`case-list`); the browser agent runs those
   cases with `strategy-test`, writes `results.md` / `results.json`, and proposes the verdict. The main thread then comments and applies each one (below).
5. **Fall back for the `fallback` bucket** (fix not yet on the ticket's env), only with `DEFECT_VERIFY_FALLBACK=true`.
   The fallback is off by default: then `triage` puts every AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD run in `wait`, and
   that defect is SKIPPED (no comment, no label; the next run re-checks it). With it on, the fallback env is
   **tec-l-1183620** (slot `TEC_L_1183620`; `DEFECT_VERIFY_FALLBACK_ENV` overrides). For each run, in parallel with step 4:
   1. `mv <RUN_DIR>/inclusion.json <RUN_DIR>/inclusion-original.json`, reopen `build-inclusion`, and re-run
      `build-inclusion check … --env TEC_L_1183620 --json > <RUN_DIR>/inclusion.json`.
   2. `VERIFY` or `CONFIRM_IN_UI` there: verify on tec-l-1183620. Anything else: skip it as before (no comment, no
      label); the record notes `inclusion_fallback: 1`.
   3. Before any browser case, find the objects the repro needs in the inventory and **reuse** them:

      ```bash
      bash skills/strategy-object-inventory/scripts/run.sh query --env-id tec-l-1183620 --keywords "<feature, object kind, name words>" [--type report|dashboard|document] --limit 5
      ```

      Use a match that has what the case needs (same object type, the capability the repro exercises). Only when
      nothing fits, create the object on tec-l-1183620 (strategy-test authoring topics), then record it so the next run
      reuses it: `bash skills/strategy-object-inventory/scripts/run.sh record --env-id tec-l-1183620 --json '{"name":…,"object_type":…,"folder_path":…,"project":…,"open_url":…,"feature_tags":["<KEY>"],"source":"created","created_by_run":"<run name>"}'`.
      Name the reused or created objects in `cases.json` and the comment.
   4. The comment says the fix was confirmed on tec-l-1183620 because the ticket's env does not have it yet, and
      names both envs and builds.
6. **Blocked only when sure.** A `blocked` verdict needs `results.json` `blocked: { category, reason, workarounds: [...] }` (`category` (`feature-flag`, `access`, `data`, `env-down`, `inclusion-unknown` or `other`)):
   every workaround tried (another `ready` env, the fallback env (when it is on), another gate-passing account, an inventory object,
   creating the fixture) and why each failed. If a workaround was not tried, try it first. Without the evidence,
   `comment` and `apply --verdict blocked` are refused (exit 2). `wait`, `install` and an untried `unknown` are not
   blocked: skip them with no comment. An `unknown` whose reason is no ready env (`no ready env`: no env row is
   `ready` and the fallback is off) is never blocked: it is recorded as `NO_ENV` with no comment and no label; run
   `end` for it.
7. **One comment per ticket per day.** Before writing a comment:

   ```bash
   bash skills/defect-verify/scripts/run.sh comment-today <KEY> --json   # today's defect-verify comments (receipts + Jira)
   ```

   If one exists, do not add another. Edit it in place (Atlassian MCP `addOrEditJiraIssueComment` with its
   `commentId`) only when the verdict changed, opening the step with `step "<RUN_DIR>" comment open --edit <commentId>`;
   otherwise close the run without a comment. An auto-mode `comment open` is refused (exit 2) while today's comment
   exists, and when Jira cannot be read. Every auto-mode comment ends with the line `Posted by defect-verify (AI).`, so
   the check can find it.
8. `end` every run folder, then notify the owners **once per batch**, naming every run folder:

   ```bash
   bash skills/defect-verify/scripts/run.sh notify-owners <RUN_DIR> <RUN_DIR> … [--dry-run]
   ```

   It builds one Teams card from the runs whose `apply.json` has `awaiting_owner` (a pass left open): one line per
   defect (key link, summary, owner name, env, build) with an "Open in Jira" action each, and posts it to
   `TEAMS_WEBHOOK_URL`. The owner is named in text and @mentioned only when `owner.json` has an email. `--dry-run`
   prints the payload. A card over the Teams payload limit (`MAX_PAYLOAD_BYTES` in `lib/teams/client.mjs`) is split
   into several cards, in order (`--dry-run` then prints a JSON array of payloads); a defect too large even alone is
   not posted and records `notified: false`. With no webhook it warns and exits 0; it never fails the run. The notice is **off by default**:
   it posts only when `DEFECT_VERIFY_TEAMS_NOTIFY=true`; otherwise `notify-owners` prints that it is off and writes nothing. Each notified run gets `notify.json` and its record's `context.owner_notified`. A run whose
   `notify.json` already says `notified: true` is skipped and reported as already notified, so a re-run never
   posts the same defect twice; a run whose earlier notice failed is retried.
   Then `report`. Show the key, bucket, env used (ticket or fallback), verdict, comment ID, closure outcome for passed
   defects (closed or awaiting owner), and cost in one table.

## Pilot (sampling) mode

Use when the human asks for a pilot, a sample, or "how many RTT defects could the AI verify". It is **read-only**: it runs no browser cases and makes no Jira writes (no comment, no label, no transition), so no `apply`. It answers whether each sampled defect is testable now and, if not, why.

1. **Sample.** Queries the RTT Ready For Validation queue ([filter 30581](https://strategyagile.atlassian.net/issues?filter=30581); the JQL is built in `scripts/lib/pilot/sample.mjs` from the roster in `lib/qa-owners/consumption.json`) and draws a seeded random sample:

   ```bash
   bash skills/defect-verify/scripts/run.sh pilot sample [--count 5] [--seed <n>]   # prints PILOT_DIR=<MAIN>/output/defect-verify/_pilot/<ts>-<runtime>
   ```

   `sample.json` records the JQL, the seed, the population keys and the sample. The same `--seed` against the same queue replays the same sample. Tell the human the seed.
2. **Assess each sampled defect** (read-only; for 5 defects, one subagent per defect in parallel is fine. Each subagent returns its entry and may save it as `<PILOT_DIR>/assess/<KEY>.json`, but never writes `assessments.json`):
   - read the ticket with `jira-cli`: description, comments, linked issues and PRs;
   - resolve its env with `run.sh envs <KEY>`, then run `build-inclusion check … --env <slot> --json` against the `ready` slot (never `--allow-upgrade`, never `INSTALL_APP`);
   - decide whether the repro steps, env, data and accounts are enough to write the case list. Run `bin/strategy-test-account-gate` for the slot's account when credentials exist.

   Mark it `testable: true` only when every check below passes. Otherwise use the first category that applies:

   | category | when |
   |---|---|
   | `env-not-configured` | the repro env is supported (`run.sh envs <KEY>` says `slot-missing`) but its `QA_ENV_<SLOT>` keys aren't in `.env`; name them in `reason` |
   | `fix-not-in-env` | inclusion `AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD` or `INSTALL_APP` |
   | `inclusion-unknown` | inclusion `UNKNOWN`, or no linked PR to check |
   | `missing-repro` | no steps, expected result or object/dashboard to open |
   | `missing-env-or-data` | no env named, the env is `unsupported`/`unknown`, or the named project/object is not reachable |
   | `missing-credentials` | no `QA_LIBRARY_<SLOT>_*` account, or the account gate refuses it |
   | `unsupported-surface` | a surface strategy-test can't drive (native mobile, Workstation desktop, a third-party tool) |
   | `other` | anything else, named in `reason` |

3. **Record** (orchestrator only, after every assessor is done) all assessments in `<PILOT_DIR>/assessments.json`, one entry per sampled key:

   ```json
   [{ "key": "BCFR-7079", "testable": false, "category": "missing-repro", "reason": "one line: why it can't be verified", "evidence": ["what you read or ran, e.g. build-inclusion nextAction=UNKNOWN"] }]
   ```

   Then validate and tally (exit 1 lists every missing key, unknown category, or empty reason/evidence):

   ```bash
   bash skills/defect-verify/scripts/run.sh pilot check "<PILOT_DIR>"   # writes summary.json, prints "<n>/<m> testable" and the categories
   ```

4. **Report.** Write `<PILOT_DIR>/pilot-report.md` yourself: the tally, a table of key / summary / testable / category / reason, and what would unblock each category. Show it to the human. Offer to run the normal [verify flow](#verify-one-defect) on the testable ones; it's a separate run, with its own gates.

## Metrics

`end` writes one `qa-task-metrics/v1` record per verified key to `<RUN_DIR>/metrics/<key>.json`,
through `lib/task-metrics` (AGENTS.md rule 7).

- **What it holds:**
  - `task_type: defect_verification`.
  - `agent_verdict`: FIXED, NOT_FIXED, BLOCKED or NOT_TESTABLE, taken from `apply.json`, else `results.json`. It is `SKIPPED`, with
    `context.skip_reason`, when the run stopped at build-inclusion `AWAIT_ENV_UPGRADE` or `WAITING_FOR_BUILD`. It is
    `NO_ENV` (`context.skip_reason: NO_ENV`) when no ready env was found and the fallback is off (`inclusion.json`
    `UNKNOWN`, reason `no ready env`). Run `end` for a skipped or no-env defect too.
  - `reference_verdict: null`; the scorecard settles verdicts through Jira.
  - `build_id`, from the inclusion target. `round_id` is the run id.
  - One `verify` attempt per `read-ticket` open.
- **`steps`:** one per trace stage, each with its own cost, tokens, AI time, wall time and status. The phases are:
  - Jira read (`read-ticket`);
  - Build inclusion;
  - Case plan (`case-list`, `approve-cases`);
  - Case verify (`browser-confirm`, where the browser subagent's cost goes);
  - Verdict (`verdict`, `approve-verdict`);
  - Comment post;
  - Apply.

  The approve steps are gates. Usage outside every step is `(between steps)`. When the transcript records its API
  requests, each step also has `model` and `effort`: the most-used model and thinking effort among the requests in its
  window (null when none).
- **Stage facts in `context`:**
  - from `inclusion.json`: the next action, the checks, the build;
  - from `cases.json`: cases planned and approved;
  - from `results.json`: cases passed, failed and blocked, screenshots, `not_testable_category`, `blocked_category`, and `blocked_reason`
    (`blocked.reason`, at most 80 characters; the scorecard's Next step reads `unblock: <reason>`);
  - verdict corrected;
  - from `comment-receipt.json`: comment posted and its id;
  - from `apply.json`: label applied, transition, and `awaiting_owner` (1 for an applied pass left open);
  - from `notify.json`: `owner_notified` (0/1; null when notify-owners did not run);
  - `trace_complete` and `stages_missing` (a verdict run, NOT_TESTABLE included, expects every stage; an auto-mode
    run expects no `approve-cases` or `approve-verdict`; a NOT_TESTABLE `browser-confirm` may be `skipped`; a SKIPPED
    or NO_ENV run expects only `read-ticket` and `build-inclusion`);
  - `mode`: `auto` or `interactive` (from `mode.json`; a run without it is interactive);
  - `effort`: the run's most-used thinking effort, null when the transcript names none (never guessed).

  A fact whose file is missing is null.
- **Cost:** this session's own transcripts, read at `end`.
  - A single run prices the session inside its stamp window.
  - A batch run prices only its own share: its step windows plus its browser subagent. What no run owns goes to one
    `verify_batch` record in the first run folder, so the batch's records add up to the session.
  - Without a transcript (Codex, or a deleted log), the record is `llm_cost_source: "unavailable"` with a null cost and no steps.
- **Human effort:** in an interactive run, at each owner gate, ask the owner how many minutes they spent and record the answer with
  `node lib/task-metrics/cli/effort.mjs --run-dir "<RUN_DIR>" --skill defect-verify --activity approve-cases|approve-verdict --minutes <n>`.
  - The record's `human_intervention_minutes` is the sum of the entries.
  - `context.gate_wall_seconds` is the time the gates stayed open.
  - In batch mode, the one combined case-list approval is recorded once, in the first run folder, with `--round batch`.
    It lands on the `verify_batch` record.
- **Pilot:** `pilot check` writes one `defect_assessment` record per sampled key to `<PILOT_DIR>/metrics/`. Its verdict is
  `testable` or the category, and its cost is the assessor subagent's. A `verify_batch` record holds the rest.
  `pilot sample` and `pilot check` stamp the session.
- **If writing fails:** a failed write is a warning, and `end` still exits 0.
- **Reader:** the harness scorecard reads these records for verify cost, time and stages. It never reads the session logs.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Yes | Jira access |
| `DEFECT_VERIFY_AUTO_CLOSE` | No | Set to `true` to close passed defects without confirmation in auto mode (default: `false`) |
| `DEFECT_VERIFY_CLOSE_TRANSITION` | No | Name of the transition that closes a passed defect (default: the transition whose target status is Done) |
| `DEFECT_VERIFY_JIRA_TIMEOUT_MS` | No | Timeout for each Jira command in `apply` (default 60000) |
| `DEFECT_VERIFY_FALLBACK` | No | Set to `true` to let an auto batch fall back to another env when the fix is not on the ticket's env yet (default: off, the defect is skipped) |
| `DEFECT_VERIFY_FALLBACK_ENV` | No | Env (host or slot) the fallback uses when `DEFECT_VERIFY_FALLBACK=true` (default `tec-l-1183620`) |
| `DEFECT_VERIFY_TEAMS_NOTIFY` | No | Set to `true` to turn on the notify-owners Teams card (default: off) |
| `DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES` | No | Comma-separated Jira account ids whose passed defects close directly in auto mode (default: xuyin's account; empty: none) |
| `TEAMS_WEBHOOK_URL` | For notify-owners | Teams incoming webhook, read from the env only (never an argument); unset: notify-owners warns and exits 0 |
| `DEFECT_VERIFY_TZ` | No | IANA time zone for "one comment per ticket per day" (default: the machine's) |
| `QA_SKILLS_MAIN_ROOT` | No | Overrides the primary-checkout root for the run folder |
| `QA_LIBRARY_<SLOT>_URL/_USER/_PASS` | For browser checks | Test accounts, see `strategy-test` |
| `QA_ENV_<SLOT>_*` | For inclusion checks | Env slot, see `build-inclusion` |
