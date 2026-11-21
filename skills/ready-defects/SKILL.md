---
name: ready-defects
disable-model-invocation: true
description: Human-invoked verify queue for Ready For Validation defects. Lists the current user's defects, proves the fix is in the test env (build-inclusion), confirms it with strategy-test, then, after human approval, posts the comment and labels the ticket ai-verify-pass (and closes it), ai-verify-failed or ai-verify-blocked.
version: 2.0.0
command: bash skills/ready-defects/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-ready-defects" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-ready-defects" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Ready Defects Skill

Works through the defects waiting for validation. **Run only when a human invokes it** (`/ready-defects`). The agent never starts it on its own, and it never writes to Jira without the human's explicit go-ahead.

## Queue

```bash
bash skills/ready-defects/scripts/run.sh list [--json]
```

JQL (reporter or assignee is you, oldest update first):

```text
type = Defect AND (assignee = currentUser() OR reporter = currentUser() )AND status = "Ready For Validation" ORDER BY updatedDate ASC
```

Each row shows key, priority, last update, summary, and any earlier `ai-verify-*` label. Ask the human which defect to take (default: the first). Take one defect at a time.

## Verify one defect

1. **Read the ticket** with `jira-cli`: description, every comment, linked issues, and every linked PR. Ask for the test env slot (`--env`) if the ticket and the human do not name one.
2. **Prove the fix is in the env.** Run `build-inclusion check --key <KEY> --pr <url> … --env <SLOT> --json` and act on `nextAction` exactly as [strategy-test issue-confirmation](../strategy-test/workflows/issue-confirmation.md) step 1a says:

   | nextAction | Outcome |
   |---|---|
   | `VERIFY` | go to step 3 |
   | `INSTALL_APP` | install with `mobile-app`, re-check |
   | `AWAIT_ENV_UPGRADE`, `WAITING_FOR_BUILD` | **skip**: no label, no comment. Tell the human the fix is not in the env yet and when to re-check. Never mark it blocked. Do not pass `--allow-upgrade` unless the env owner approved |
   | `UNKNOWN` | propose `blocked` and name the missing evidence |

3. **Confirm the fix** with the `strategy-test` skill, following its [issue-confirmation workflow](../strategy-test/workflows/issue-confirmation.md): list the cases from the description, comments and PR, get the human's approval of the list, then run the approved cases in the browser. Use only accounts that pass `bin/strategy-test-account-gate`. Missing credentials stop the run and become a `blocked` proposal.
4. **Propose a verdict** from the evidence:

   | Verdict | Use when | Label | Ticket |
   |---|---|---|---|
   | `pass` | inclusion is `VERIFY` and every approved case passed | `ai-verify-pass` | closed |
   | `failed` | the defect still reproduces | `ai-verify-failed` | stays in Ready For Validation |
   | `blocked` | the check could not run (credentials, env, fixture, build, missing information) | `ai-verify-blocked` | stays in Ready For Validation |

## Human gate (mandatory)

Before any Jira write, show the human, in one message: the verdict, the case table with observed results, the build-inclusion result, the screenshots, the draft comment, and the exact plan:

```bash
bash skills/ready-defects/scripts/run.sh apply <KEY> --verdict pass|failed|blocked
```

That prints the label (and, on pass, the close) and exits **4** without touching Jira. Wait for an explicit approval or a correction. Approval of one defect does not cover the next one.

## After approval

1. **Comment first.** Post the evidence comment with `jira-cli` using the HTML path (Done shape in [rich-comment.md](../jira-cli/references/rich-comment.md#done--validation-comment-bcin-10451-shape); the verdict lozenge reads Pass, Fail or Blocked). A failed comment says what still reproduces, and a blocked comment says what is missing. If the comment fails, stop and do not apply the label.
2. **Then apply:**

   ```bash
   bash skills/ready-defects/scripts/run.sh apply <KEY> --verdict pass|failed|blocked --confirmed
   ```

   The label goes on first; on `pass` the ticket is then moved with the transition named by `JIRA_RTT_CLOSE_TRANSITION` (default `Done`). If the move fails the label stays and the command exits 3: tell the human, do not retry with a guessed transition name.
3. **Receipt.** Write `output/rtt-verify/<KEY>/<yyyymmddThhmmZ>-jira-bot/receipts/evidence.json` as [bots/jira-bot.md](../../bots/jira-bot.md) describes.
4. Offer the next defect in the queue.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Yes | Jira access |
| `JIRA_RTT_CLOSE_TRANSITION` | No | Transition used to close a passed defect (default `Done`; set it to your workflow's name) |
| `QA_LIBRARY_<SLOT>_URL/_USER/_PASS` | For browser checks | Test accounts, see `strategy-test` |
| `QA_ENV_<SLOT>_*` | For inclusion checks | Env slot, see `build-inclusion` |

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "ready-defects" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
