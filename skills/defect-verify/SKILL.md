---
name: defect-verify
disable-model-invocation: true
description: Human-invoked verify queue for Ready For Validation defects. Lists the current user's defects, proves the fix is in the test env (build-inclusion), confirms it with strategy-test, records every step's time, tokens and cost, then, after human approval, posts the comment and labels the ticket ai-verify-pass (and closes it), ai-verify-failed or ai-verify-blocked.
version: 3.0.0
command: bash skills/defect-verify/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-defect-verify" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-defect-verify" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Defect Verify Skill

Works through the defects waiting for validation. **Run only when a human invokes it** (`/defect-verify`). The agent never starts it on its own, and it never writes to Jira without the human's explicit go-ahead.

## Queue

```bash
bash skills/defect-verify/scripts/run.sh list [--json]
```

JQL (reporter or assignee is you, oldest update first):

```text
type = Defect AND (assignee = currentUser() OR reporter = currentUser() )AND status = "Ready For Validation" ORDER BY updatedDate ASC
```

Each row shows key, priority, last update, summary, and any earlier `ai-verify-*` label. Ask the human which defect to take (default: the first), or whether to verify several in [batch mode](#batch-mode).

## Run folder and trace (every defect)

All output for one defect goes to **one run folder in the primary checkout**, never a worktree or managed clone, `~/Work`, or a scratchpad:

```bash
bash skills/defect-verify/scripts/run.sh start <KEY>        # prints RUN_DIR=<MAIN>/output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>
```

```text
<RUN_DIR>/
  receipts/session-*.json   start/end stamp (scorecard prices the session)
  trace.jsonl               step open/close records
  inclusion.json            build-inclusion --json result
  cases.json                approved case list
  screenshots/NN-*.png      browser evidence
  results.md, results.json, notes.md, raw/, pdf/
  comment.json              comment payload posted (or drafted)
  apply.json                apply plan and outcome
  cost_report.json, cost_report.md
```

Wrap every step below in `step` records. Steps: `read-ticket`, `build-inclusion`, `case-list`, `approve-cases`, `browser-confirm`, `verdict`, `approve-verdict`, `comment`, `apply`.

```bash
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" <step> open
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" <step> close [--status ok|failed|skipped] [--note "<why>"]
```

Shell state may not survive between tool calls: pass the literal `RUN_DIR` printed by `start`. A failed stamp or step record prints a warning and never stops the run.

## Verify one defect

1. **Read the ticket** (`read-ticket`) with `jira-cli`: description, every comment, linked issues, and every linked PR. Ask for the test env slot (`--env`) if the ticket and the human do not name one.
2. **Prove the fix is in the env** (`build-inclusion`). Run `build-inclusion check --key <KEY> --pr <url> … --env <SLOT> --json`, save the JSON to `<RUN_DIR>/inclusion.json`, and act on `nextAction` exactly as [strategy-test issue-confirmation](../strategy-test/workflows/issue-confirmation.md) step 1a says:

   | nextAction | Outcome |
   |---|---|
   | `VERIFY` | go to step 3 |
   | `INSTALL_APP` | install with `mobile-app`, re-check |
   | `AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD` | **skip**: no label, no comment. Tell the human the fix is not in the env yet and when to re-check. Never mark it blocked. Do not pass `--allow-upgrade` unless the env owner approved |
   | `CONFIRM_IN_UI` | go to step 3; the case list starts with a case that checks each changed string in the served UI (step 1a of issue-confirmation). Never propose `blocked` for this alone |
   | `UNKNOWN` | propose `blocked` and name the missing evidence |

3. **Confirm the fix** with the `strategy-test` skill, following its [issue-confirmation workflow](../strategy-test/workflows/issue-confirmation.md) with this `RUN_DIR` as its run folder: list the cases (`case-list`, saved to `cases.json`), get the human's approval of the list (`approve-cases`), then run the approved cases in the browser (`browser-confirm`, screenshots in `<RUN_DIR>/screenshots/`). Use only accounts that pass `bin/strategy-test-account-gate`. Missing credentials stop the run and become a `blocked` proposal.
4. **Propose a verdict** (`verdict`, written to `results.md`) from the evidence:

   | Verdict | Use when | Label | Ticket |
   |---|---|---|---|
   | `pass` | inclusion is `VERIFY` (or `CONFIRM_IN_UI` and the served-string case passed) and every approved case passed | `ai-verify-pass` | closed |
   | `failed` | the defect still reproduces | `ai-verify-failed` | stays in Ready For Validation |
   | `blocked` | the check could not run (credentials, env, fixture, build, missing information) | `ai-verify-blocked` | stays in Ready For Validation |

## Human gate (mandatory, `approve-verdict`)

Before any Jira write, run `bash skills/defect-verify/scripts/run.sh report "<RUN_DIR>"` and show the human, in one message: the verdict, the case table with observed results, the build-inclusion result, the screenshots, the draft comment, the cost totals line from the report, and the exact plan:

```bash
bash skills/defect-verify/scripts/run.sh apply <KEY> --verdict pass|failed|blocked --run-dir "<RUN_DIR>"
```

That prints the label (and, on pass, the close transition read from the ticket's workflow) and exits **4** without touching Jira. Wait for an explicit approval or a correction. Approval of one defect does not cover the next one.

## After approval

1. **Comment first** (`comment`). Post the evidence comment with `jira-cli` using the HTML path (Done shape in [rich-comment.md](../jira-cli/references/rich-comment.md#done--validation-comment-bcin-10451-shape); the verdict lozenge reads Pass, Fail or Blocked) and save the payload as `<RUN_DIR>/comment.json`. A failed comment says what still reproduces, and a blocked comment says what is missing; failed and blocked comments may have no mentions (`to: []`). If the comment fails, stop and do not apply the label.
2. **Then apply:**

   ```bash
   bash skills/defect-verify/scripts/run.sh apply <KEY> --verdict pass|failed|blocked --run-dir "<RUN_DIR>" --confirmed
   ```

   The label goes on first. On `pass` the ticket is then moved with the transition whose target status is Done (`DEFECT_VERIFY_CLOSE_TRANSITION` overrides the name). No matching transition, more than one, a Jira error or a timeout exits 3: the label stays; tell the human, and do not retry with a guessed transition name. `apply` records its own `apply` step.
3. **End the run:**

   ```bash
   bash skills/defect-verify/scripts/run.sh end "<RUN_DIR>"
   ```

   This closes any step left open (as failed), writes the end stamp and `cost_report.json` / `cost_report.md`. Tell the human the totals line.
4. Offer the next defect in the queue.

## Batch mode

When the human asks to verify several (or all) defects:

1. `start` one run folder per defect, and record `batch-dispatch` in the first one while you dispatch.
2. Read every ticket and run build-inclusion for each, then present **all case lists in one message** for one approval.
3. Dispatch **one browser subagent per defect, in parallel**. Each subagent's prompt names its own `RUN_DIR` (that is how the cost report attributes its tokens) and tells it to record its steps there with `run.sh step`.
4. Approve each verdict **separately**: one human gate per defect before its comment and `apply`, as above.
5. `end` every run folder.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Yes | Jira access |
| `DEFECT_VERIFY_CLOSE_TRANSITION` | No | Name of the transition that closes a passed defect (default: the transition whose target status is Done) |
| `DEFECT_VERIFY_JIRA_TIMEOUT_MS` | No | Timeout for each Jira command in `apply` (default 60000) |
| `QA_SKILLS_MAIN_ROOT` | No | Overrides the primary-checkout root for the run folder |
| `QA_LIBRARY_<SLOT>_URL/_USER/_PASS` | For browser checks | Test accounts, see `strategy-test` |
| `QA_ENV_<SLOT>_*` | For inclusion checks | Env slot, see `build-inclusion` |

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "defect-verify" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
