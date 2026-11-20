# A scheduler may start a headless orchestrator session

## Status

Accepted — 2026-11-19 (proposed 2026-11-18, owner decision 2 in
`docs/2026-11-18-automation-review/CAPABILITY-MAP.md` §10; the `scheduler` spec was approved 2026-11-18 and
the launcher was built in T24).

## Context

CLAUDE.md's Spawn Bridge rule: dispatch is orchestrator-only. A skill that needs a subagent writes
a spawn manifest and stops, the calling agent dispatches it, and no code path shells out to a
`claude`/`codex` CLI or a hosted API to stand in for a subagent. The rule exists because a removed
selector silently auto-detected a `claude` binary, so a run that looked normal used a different
model, tool set and cost profile (BCIN-8194 pilot, 2026-07-27).

`automation-review` must run every other day without the owner present (owner, 2026-11-18). Its
deterministic stages run from launchd, but judgment, synthesis and hand checks need an agent session
to dispatch subagents. There is nobody at the keyboard to be the calling agent.

## Decision

- A scheduler (launchd job → `scripts/scheduled.sh`) may start **one top-level, non-interactive
  Claude Code session** whose prompt invokes the skill (`/automation-review scheduled --profile <p>`).
- That session **is the orchestrator**. It dispatches subagents natively through the Agent tool.
  The skill's scripts still only write manifests and stop, exactly as in an interactive session.
- What keeps this from being the forbidden pattern:
  - **Explicit, not detected.** The scheduler always runs the same runtime. The model is pinned in
    the profile and passed as a flag. Nothing is chosen from what happens to be installed or from
    an unset variable. A missing binary is an error, never a fallback.
  - **Top of the tree only.** The CLI starts the orchestrator, never a subagent. No script started
    by that session may start another agent CLI. `lib/tests/noBridgeSelector.test.mjs` stays as it
    is, and a new test pins that `claude` appears only in `scheduled.sh`.
  - **Measured.** The session stamps its own id (`lib/run-receipt`), so the scorecard reports its
    cost, tokens and model from Claude Code's own record.
  - **Bounded.** A fixed tool allow-list, a wall-clock timeout, and a single-flight lock per profile.
- One session per stage family (review, hand check) keeps cost attribution clean (Stage 2 §4.3).

## Consequences

- Scheduled runs cost what an interactive run costs, and the scorecard shows that cost per run.
- The exception is narrow: a launcher for the orchestrator, named in one script, pinned by a test.
  Any other skill that wants scheduling cites this ADR and adds its own launcher test.
- The exact CLI flags (non-interactive mode, model, allowed tools, permission mode) are checked
  against current Claude Code documentation when the `scheduler` module is built, not assumed here.

## Amendment (owner, 2026-11-19 / 2026-11-20): the trigger is the Grok bot, not launchd

Status of the amendment: **accepted 2026-11-20 (owner approved `SPEC-scheduler` "F2").** The decision above stands for the launcher:
`scheduled.sh` alone starts `claude`, top of the tree, pinned model, tool allow-list, timeout, lock. What changes:

- **Trigger.** launchd is retired for automation-review (the LaunchAgent was uninstalled 2026-11-19). The automation-review
  Grok bot fires `scheduled.sh <profile> --trigger grok-bot` hourly through Grok's `scheduler_create`; the `due` gate
  keeps the weekday slots.
- **Nesting rule, made exact.** The launcher's refusal exists so that `claude` is never a child of another agent that acts
  as its orchestrator. A Grok fire is a trigger: it runs one fixed command, dispatches nothing, and reads only the exit code
  and the log line. With `--trigger grok-bot`, `GROK_SESSION_ID` alone is accepted and every `GROK_*` variable is removed
  from the `claude` child; Claude and Codex session variables are still refused.
- **More sessions.** Sessions C (file approved defects) and D (unattended script fix, draft PR) join A and B (owner,
  2026-11-20; `SPEC-actions.md`). Each is one more `claude -p` call in `scheduled.sh` with its own allow-list; no new
  launcher.

## Implementation (T24, 2026-11-19)

Flags checked against the Claude Code 2.1.328 CLI reference and headless docs
(code.claude.com/docs/en/cli-reference, /headless) before the build. `scheduled.sh` starts:

```
claude -p "<prompt>" --model <schedule.model> --permission-mode dontAsk --output-format json \
  --strict-mcp-config --mcp-config skills/automation-review/scheduled/mcp-none.json \
  --allowedTools <schedule.tools.review | schedule.tools.hand ...>
```

- `-p` non-interactive; `--permission-mode dontAsk` denies any tool call that is not pre-approved and never
  waits (subagents inherit the mode and the rules); `--allowedTools` last, so the variadic list swallows
  nothing; an empty strict MCP config, so the operator's MCP servers do not load. No
  `--no-session-persistence`: the scorecard's usage reader needs the transcript.
- Write paths are `Edit(//<abs data root>/…)` rules (`{dataRoot}` in the profile): Edit rules cover the
  Write tool, while a `Write(path)` rule never matches.
- No timeout flag exists, so the launcher enforces the wall clock itself: the session runs in its own
  process group (`set -m`), polled each second; at the limit the group gets TERM, then KILL (exit 124).
- The launcher refuses to start inside an agent session (`CLAUDECODE` or a runtime session variable set):
  that would make the CLI a nested agent, not the top of the tree.
- Pins: `lib/tests/agentLauncherPin.test.mjs` (the binary is invoked or probed only in `scheduled.sh`);
  `lib/tests/noBridgeSelector.test.mjs` unchanged; profile validation rejects an unrestricted `Bash` rule
  and any Bash rule that starts an agent CLI.
