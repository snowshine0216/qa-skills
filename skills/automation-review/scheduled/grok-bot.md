# automation-review Grok bot: hourly trigger for scheduled runs

Versioned instructions for the Grok session that triggers automation-review's scheduled runs
(SPEC-scheduler "F2", ADR 0054 "Amendment"). The bot is a **trigger, not an orchestrator**: on each fire
it runs one fixed command, reads its exit code and its last output line, and dispatches nothing.
`skills/automation-review/scripts/scheduled.sh` decides everything else: the weekday gate (`schedule due`),
the lock, sessions A, B, C and D (C files the owner-approved tickets, SPEC-actions F4; D opens a draft PR per
owner-approved script fix, at most 3 per fire, SPEC-actions F5), and the logs. It is also
the only place that starts `claude`.

## 1. Start the bot session (owner, once per login)

Start it from a terminal, in the **primary checkout** (not a worktree or a managed clone). The data root
is the primary checkout, and the hourly command is a relative path:

```bash
cd /path/to/qa-skills                        # the primary checkout
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25 > /dev/null
command -v node playwright-cli claude        # all three must print a path
grok --permission-mode dontAsk \
  --allow 'Bash(bash skills/automation-review/scripts/scheduled.sh:*)'
```

- **PATH.** The fires inherit this session's environment. `scheduled.sh` needs `node` (nvm) and
  `claude` on PATH, and session B's hand agents need `playwright-cli`, which lives in the same nvm bin as
  node. When `playwright-cli` is missing, the run is logged as a `no-playwright-cli` skip (exit 2) and the
  hand check waits for the next fire. Keep the proxy variables you normally use for Jenkins and Library.
- **Tool rules.** Allow only that one Bash rule plus the scheduler tools (`scheduler_*`:
  `scheduler_create`, `scheduler_list`, `scheduler_delete`) and the background-wait tool
  (`get_command_or_subagent_output`). Do not allow any other Bash command, any
  edit, or any MCP server.
- Keep the session open. A fire runs as a detached background subagent of this session.
- **Long commands.** Grok's shell tool stops a foreground command after `[toolset.bash] timeout_secs`
  (default 120 s), and one chain runs for hours (session A up to 90 min, B up to 120 min, C up to 30 min, D up to 60 min per fix plus its scheduler-run chain up to 90 min). The fire prompt
  therefore starts the command in the background (`block_until_ms: 0`) and waits for it with
  `get_command_or_subagent_output`. Do not shorten that by raising `timeout_secs` globally.

## 2. Create one task per profile (in the bot session)

There is one task per profile, one per file in `skills/automation-review/profiles/`. Today that is
five (`reporteditor`, `grid`, `customapp`, `libraryhome`, `subscription`), and each fire runs exactly one of these commands:

| Profile | The one command its task runs (cwd = the primary checkout) |
| --- | --- |
| `reporteditor` | `bash skills/automation-review/scripts/scheduled.sh reporteditor --trigger grok-bot` |
| `grid` | `bash skills/automation-review/scripts/scheduled.sh grid --trigger grok-bot` |
| `customapp` | `bash skills/automation-review/scripts/scheduled.sh customapp --trigger grok-bot` |
| `libraryhome` | `bash skills/automation-review/scripts/scheduled.sh libraryhome --trigger grok-bot` |
| `subscription` | `bash skills/automation-review/scripts/scheduled.sh subscription --trigger grok-bot` |

Call `scheduler_create` once for each:

```
scheduler_create {
  interval: "1h",
  recurring: true,
  durable: true,
  fire_immediately: false,
  prompt: <the fire prompt in section 3, with PROFILE and RENEW_BY filled in>
}
```

- `PROFILE` is the profile id (`reporteditor`, `grid`, `customapp`, `libraryhome`, `subscription`).
- `RENEW_BY` is the creation time plus 5 days, as an ISO-8601 UTC instant. Recurring tasks expire after
  **7 days**, and `scheduler_list` shows the prompt but not the expiry, so the prompt carries the date
  that leaves a 48 h margin.
- The hourly interval asks the existing `due` gate. A run starts in the first fire at or after a slot
  (at most 1 h late). A slot missed while the Mac or the bot was off is caught up within 24 h. The
  weekdays and time come from the settings (`run.sh schedule set`, or the scorecard Schedule panel), never
  from the task.

## 3. The fire prompt (one per profile, verbatim apart from PROFILE and RENEW_BY)

```
automation-review scheduled trigger: profile PROFILE, renew-by RENEW_BY.

1. Run exactly this one command, as written (nothing prepended or appended: no cd, no pipe, no
   redirection, no `; echo`), in the background: run_terminal_command with block_until_ms: 0.
     bash skills/automation-review/scripts/scheduled.sh PROFILE --trigger grok-bot
   Then wait for it with get_command_or_subagent_output (task_ids = [its task id],
   timeout_ms: 3600000), again and again until it has exited. Never kill it and never tell it to
   stop: scheduled.sh enforces its own session timeouts (exit 124).
2. Report two things: the exit code, and the last schedule-log line, which is the last line of the
   command's output that starts with {"exitCode". A not-due fire's line comes from the profile's fire
   log (output/automation-review/logs/sessions/PROFILE-fires.jsonl); every other line comes from
   output/automation-review/registry/schedule-log.jsonl. If no such line was printed, say so.
3. Renewal: if now is past renew-by (the 7-day expiry is less than 48 h away), call scheduler_list. If
   there is no newer task for profile PROFILE, call scheduler_create with the same settings
   (interval "1h", recurring true, durable true, fire_immediately false) and this prompt with
   renew-by = now + 5 days. Then call scheduler_delete on this task. Create first, delete second, so a
   failure never leaves the profile without a task.

Rules: never run `claude` yourself and never start any other agent; never add --force; never run
any other command; do not retry a failed command. Exit codes: 0 done or a normal skip, 1 a session
failed or stopped short, 2 environment, 124 a session timed out. Every case is already logged by
scheduled.sh.
```

## 4. What the owner sees

- `bash skills/automation-review/scripts/run.sh schedule status --profile <p>` shows `trigger: grok-bot`
  and `lastFire` (the newer of the last schedule-log line and the last fire-log line).
- In the scorecard's Automation review tab, the Schedule panel shows "Trigger: Grok bot — last fire
  <time>".
- `schedule-log.jsonl` lines carry `trigger: "grok-bot"`. Hourly `not-due` fires go only to
  `output/automation-review/logs/sessions/<profile>-fires.jsonl`.
- A lapsed bot (session closed, task expired) shows up as missed slots in `areview.on-schedule`.
  Nothing hides it.

## 5. Forced run (owner, from a terminal, not from the bot)

Run `bash skills/automation-review/scripts/scheduled.sh <profile> --force` in a plain terminal (no agent
session) to run outside a slot. The bot never forces a run.

## To confirm in the F2c live check

- That a background command started by a fire keeps running for hours and the fire's wait sees it exit
  (and whether a fire subagent has its own time limit).
- Whether a `durable: true` task also expires after 7 days (documented for `/loop`). The renew-by rule
  is harmless either way.
- Whether a fire's background subagent can call the `scheduler_*` tools. If it cannot, renew from the bot
  session by hand: run `scheduler_list`, then re-create any task past its renew-by.
