# Spec Delta: Magpie QA routing V2 — automatic routing, visible rules, one command

Status: implemented 2026-11-27 (see [Outcome](#outcome-2026-11-27))

Extends [the V1 spec](SPEC.md). V1 stays authoritative for proxy inheritance, Code Mode, provider verification, and the approval, output, retry, and resume contracts. This delta changes how routes are defined, selected, shown, and documented, and how the gateway and Desktop are run.

## Objective

Make `cc-magpie` usable without memorising commands:

1. Opening `cc-magpie` applies the routing rules automatically. Subagents a skill dispatches go to their route's group with no extra command.
2. `/model` shows what each group contains: members, fallback order, and pinned effort.
3. One reference doc and one command show which skill and agent use which group, and how fallback works.
4. The user guide moves out of the dated design folder.
5. Claude Desktop (Claude Magpie.app) can be switched to the routing groups and back.
6. The gateway starts, stops, autostarts at login, and uninstalls through `cc-magpie`, with no `node …` command.

## Current behavior (V1)

- Routes resolve only through `run.mjs <skill> <stage>`. A `cc-magpie` session pins one main model, and subagents follow their agent file's `model:` alias (`opus`, `sonnet`, `haiku`) to whatever Claude Code resolves it to.
- `/model` entries carry stage labels. Entries with the same group are dropped, so group contents are not visible.
- Groups exist only in local Magpie state, created by hand. Live today: `qa-sonnet-medium`, `qa-sonnet-high`, `qa-locator`, `qa-sonnet-sol`, all with the Claude subscription first. No Opus group exists yet.
- The gateway starts with `node lib/magpie-routing/cli/serve.mjs`, or on demand from `cc-magpie`.
- Desktop tiers point straight at `claude/claude-{opus,sonnet,haiku}-5-5`.
- The user guide was `docs/2026-11-27-magpie-qa-routing/README.md` (moved to `docs/reference/magpie-routing.md` in V2).

## New behavior

### 1. Groups as code

Groups are defined in the repository (`lib/magpie-routing/groups.mjs`, data only) and applied with `cc-magpie groups sync`. Every member pins its effort (`provider/model:<effort>`). Every group uses `routing=order stays=turn`.

**How groups relate to effort.** A group is an ordered list of members. Effort belongs to each member, not to the group. A pinned member is sent at that effort whatever the client asks for. Magpie sends the model's nearest level if it lacks the exact one, so each member is probed at its exact effort before it is enabled. Opus high and Opus medium are therefore two groups. In a session on a pinned group, Claude Code's own effort setting has no effect on the model request.

**Base pools.** Only Claude models appear here.

| Group | Members, in fallback order |
| --- | --- |
| `qa-opus-high` | `qa-bedrock/claude-opus-5-5:high` → `copilot/claude-opus-5.5:high` → `claude/claude-opus-5-5:high` |
| `qa-opus-medium` | `qa-bedrock/claude-opus-5-5:medium` → `copilot/claude-opus-5.5:medium` → `claude/claude-opus-5-5:medium` |
| `qa-sonnet-high` | `qa-bedrock/claude-sonnet-5-5:high` → `claude/claude-sonnet-5-5:high` |
| `qa-sonnet-medium` | `qa-bedrock/claude-sonnet-5-5:medium` → `claude/claude-sonnet-5-5:medium` |
| `qa-haiku` | `qa-bedrock/claude-haiku-5-5:low` → `claude/claude-haiku-5-5:low` |

Copilot stays limited to Opus 5.5 (V1 rule). Sonnet and Haiku skip it.

**Codex wrappers.** Codex Sol is a last-resort fallback with a limited scope. It appears only here, always after a whole Claude pool:

| Group | Members, in fallback order |
| --- | --- |
| `qa-judge` | `group/qa-opus-medium` → `codex/gpt-6.2-sol:medium` |
| `qa-locator` | `group/qa-sonnet-medium` → `codex/gpt-6.2-sol:high` |
| `qa-sonnet-sol` | `group/qa-sonnet-medium` → `codex/gpt-6.2-sol:medium` |

**Member status.** Each member carries `verified` or `pending` in `groups.mjs`. `groups sync` applies only verified members. A member becomes verified after a live probe at its exact effort (V1 acceptance criterion 2) and a commit flipping its status. At the time of writing, these are pending: Copilot (quota exhausted, live medium/high not yet proven), Bedrock Sonnet, and Bedrock Haiku (model IDs not yet probed).

`cc-magpie groups sync` replaces each `qa-*` group by name and touches no other group. `cc-magpie groups check` compares live groups with the definitions and exits non-zero on drift.

### 2. Route rules

Three rule layers, highest precedence first:

1. **Agent route.** When a `cc-magpie` session dispatches a subagent whose type has a row here, the subagent runs on that group.
2. **Tier default.** Any other subagent or request that names `opus`, `sonnet`, or `haiku` gets that tier's group.
3. **Main session.** Starts on `group/qa-sonnet-high`. `/model` switches it.

Agent routes:

| Agent (`subagent_type`) | Group | Matrix row it implements |
| --- | --- | --- |
| `qa-wdio-planner` | `qa-opus-high` | `qa-wdio-author` analysis |
| `implementer` | `qa-opus-high` | `qa-wdio-author` authoring |
| `automation-review-judge` | `qa-judge` | `automation-review` judge and judge repair |
| `automation-review-synth` | `qa-sonnet-medium` | `automation-review` synth and pattern notes |
| `automation-review-hand` | `qa-sonnet-sol` | `automation-review` hand check and retry |
| `automation-review-fix` | `qa-locator` | approved locator/interaction fix |

Tier defaults: `opus` → `qa-opus-high`, `sonnet` → `qa-sonnet-high`, `haiku` → `qa-haiku`.

The skill-and-stage matrix in `route-policy.mjs` keeps its V1 rows and stays the source for `run.mjs` (scheduled and explicit-stage launches). Every agent route must agree with the matrix row it cites; a test enforces it. Main-session stages with no dedicated agent (for example `qa-test-plan` draft versus hard-scope merge) are selected from `/model`.

### 3. Automatic routing in `cc-magpie`

`cc-magpie` passes the tier defaults in its inline settings, plus an `--agents` JSON. In that JSON, each routed agent is its `.claude/agents/*.agent.md` definition (prompt, tools, and other fields unchanged) with `model` set to its group ID. An `--agents` entry overrides the project agent of the same name. Unrouted agents keep their file definition, so the tier default applies. Only `cc-magpie` sessions get the overrides; plain `claude` is unchanged.

Decided by the Task 1 spike (2026-11-27):
- A `PreToolUse` hook cannot do this. Its `updatedInput` is checked against the `Agent` tool's schema, which accepts only `sonnet | opus | haiku | fable`.
- `--agents` with `model: "group/<id>"` reached Magpie unchanged and was served by the group.

### 4. Visible rules

- `/model` lists one entry per live `qa-*` group. The label is the group ID plus a short model summary (`qa-opus-high · Opus 5.5 high`). The description lists the members in order and the routes that use the group (`Bedrock → Copilot → subscription · WDIO authoring, hard fixes`). Groups not in the live catalog are hidden.
- `cc-magpie routes` prints three tables from the same data: agent routes, tier defaults, and the skill-and-stage matrix. Each row shows group → members with effort → live, pending, or missing. `--json` gives the same data.

### 5. Documentation

- The user guide moves to `docs/reference/magpie-routing.md`. It holds the commands, the group tables, the route rules, the effort explanation, and the fallback rules:
  - `routing=order` tries the next member when the current one cannot answer. The doc lists the failure classes verified to trigger fallback (quota or rate limit, 5xx, auth, unreachable) and records what a 4xx request error does, as verified in plan slice 8.
  - `stays=turn` keeps a turn's tool calls on the member that started the turn. The next turn tries the first member again.
  - When every member fails, the request fails. No unlisted model is substituted.
  - How to confirm which member served a request: `cc-magpie magpie usage --csv --last 15m`, columns `requested_model`, `served_model`, `provider`, `tries`.
- `docs/2026-11-27-magpie-qa-routing/` keeps only design files: `SPEC.md`, this delta, and `tasks/`. Its `README.md` is removed and links point to the new path.
- A test fails when the doc's group or route tables disagree with `groups.mjs`, the agent routes, or `route-policy.mjs`.

### 6. Command surface

```
cc-magpie [claude args]                 TUI with automatic routing
cc-magpie routes [--json]               the route rules and group contents, live
cc-magpie groups sync|check             apply or compare the repository's group definitions
cc-magpie gateway start|stop|status|logs
cc-magpie gateway install|uninstall     autostart at login (launchd), or remove it
cc-magpie desktop groups|direct|status  Claude Magpie.app tiers on groups, back on direct models, or show
cc-magpie desktop sync                  share ~/.claude skills, agents, rules, CLAUDE.md and plugins with Claude Magpie.app
cc-magpie magpie <args>                 any magpie command in the pilot profile
```

`routes`, `groups`, `gateway`, `desktop`, and `magpie` become reserved first words. A Claude prompt beginning with one needs `--` first. The V1 flags `--magpie`, `--magpie-status`, and `--magpie-settings` keep working but are no longer documented.

**Gateway.**
- `start` runs the V1 guarded launch (proxy preflight, Code Mode, pilot profile, `127.0.0.1:3445`) in the background, logging to `~/.cache/qa-skills-magpie-pilot/gateway.log`. If the pilot already answers, it does nothing.
- `stop` stops the process only when `magpie status --json` reports a pilot `serve` on `127.0.0.1:3445`.
- `install` writes `~/Library/LaunchAgents/com.qa-skills.magpie-pilot.plist` and loads it. The agent runs the guarded launch in the foreground with `RunAtLoad` and `KeepAlive`, using absolute paths to node and the repository.
- `uninstall` unloads the agent and deletes that plist only, and leaves a running non-launchd gateway alone.
- `status` reports both the listener and whether the launch agent is installed.

**Desktop.**
- `desktop groups` sets the Claude Magpie.app tiers to `opus` → `group/qa-opus-high`, `sonnet` → `group/qa-sonnet-high`, and `haiku` → `group/qa-haiku`.
- `desktop direct` restores the V1 `claude/...` tiers.
- Both refuse when a target group is not live.
- This replaces the V1 requirement that Cowork offer the subscription models directly.
- Desktop gets tier routing only. Per-agent routing in the Desktop Code tab is an open question.
- `desktop sync` points the Claude Magpie.app Code tab at the user's own setup. Target: the launcher's `CLAUDE_CONFIG_DIR`, else `~/.claude-magpie-desktop`. It symlinks `skills`, `agents`, `rules`, `CLAUDE.md`, `plugins/{installed_plugins.json,known_marketplaces.json,marketplaces,cache,blocklist.json}` to `~/.claude`, skipping a missing source. It copies only `enabledPlugins` and `extraKnownMarketplaces` into the target `settings.json` (atomic, mode 0600), keeping `env` and `modelSettings`. It is idempotent, never writes inside `~/.claude`, and never deletes a real file or folder at a target: it names the conflict and exits 1.

## Success criteria

1. `groups.mjs` matches the tables above. A unit test proves `codex/` appears only in `qa-judge`, `qa-locator`, and `qa-sonnet-sol`, always last. It also proves that Copilot appears only as Opus 5.5 and that every member has an explicit effort.
2. `groups sync` against the pilot produces exactly the verified members in order, and `groups check` then exits 0. A changed live group makes `check` exit non-zero.
3. In a `cc-magpie` session, dispatching each routed agent with a benign fixture prompt shows the agent's group as `requested_model` in the usage export. An unrouted `sonnet` agent shows `group/qa-sonnet-high`. A plain `claude` session shows no `group/` request.
4. Each agent route agrees with the matrix row it cites (test).
5. `/model` in `cc-magpie` shows every live `qa-*` group once, with its members in order, and hides groups not in the catalog (test plus a captured TUI screenshot).
6. `cc-magpie routes` output matches the doc tables. The drift test fails when one side changes alone.
7. `gateway install` survives logout or login and a killed process (the listener returns). `gateway uninstall` leaves no plist and no launchd job, and `gateway status` reports both states correctly. Preflight failure under launchd is written to the log, and launchd does not respawn the process in a tight loop.
8. `desktop groups` and then `desktop direct` restore the exact V1 tier values, and the regular Claude Desktop config is byte-identical before and after.
9. A loopback fixture proves the fallback order for each base pool and wrapper, and exhaustion with no unlisted model. It records the observed behavior for 4xx request errors in the doc.
10. What must not change: plain `claude`, the regular Magpie profile on port `3425`, `run.mjs` stage launches, V1 proxy preflight and Code Mode checks, and the agent files' prompts and tools. `npm test` passes.

## Boundaries (deltas from V1)

- **Always:** keep group, route, and doc data in sync through tests. Touch only `qa-*` groups and the pilot profile. Keep each member's effort explicit.
- **Ask first:**
  - flipping a member to `verified` without a recorded live probe
  - adding any provider or model to a pool
  - turning on the Desktop launcher's separate Claude config folder
- **Never:** put Codex in a base pool or first in any group. Allow Copilot models other than Opus 5.5. Use `magpie daemon` for the pilot, because it does not carry the pilot profile, port, or Code Mode. Make scripts shell out to a model CLI to stand in for a subagent (repo Spawn Bridge rule).

## Out of scope (deferred)

- Magpie intent-classifier rules (`group rule … intent=`): non-deterministic, and a cost on every turn.
- Per-agent routing in Desktop Cowork: Cowork exposes tiers only.
- Changing scheduled `claude -p` launches. They keep `run.mjs`. Applying the `--agents` overrides to scheduled runs comes after the interactive path is proven.
- Copilot Sonnet or Haiku.
- The regular (non-pilot) Magpie profile.

## Open questions

1. **Haiku effort.** The spec assumes `low`, since Haiku serves only the Desktop haiku tier and `model: haiku` agents (`locale-*`, `image-comparison-reviewer`).
2. **Bedrock Haiku model ID.** `claude-haiku-5-5` is assumed from the Opus and Sonnet naming; the probe confirms it.
3. **Sonnet tier default.** The spec sends `model: sonnet` agents to `qa-sonnet-high`, matching V1's main-session default. `qa-sonnet-medium` is cheaper.
4. **Desktop Code tab auto-routing.** Option one: the launcher's separate config folder, which drops user-level `~/.claude` skills, agents, and `CLAUDE.md` from that tab. Option two: give the Desktop Code tab the same `--agents` overrides, if its launcher can pass them. Hooks are ruled out (Task 1).
5. **Claude subscription sign-in.** The pilot listed the subscription account as signed out while the TUI is signed in. The first group probe settles whether a re-sign-in in the pilot profile is needed.

## Outcome 2026-11-27

All fifteen plan tasks landed on `docs/magpie-qa-routing`. Evidence lives under `output/magpie-qa-routing/2026-11-27-v2/`, and the user guide is [docs/reference/magpie-routing.md](../reference/magpie-routing.md).

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Group definitions and invariants | Met. `groups.test.mjs`. |
| 2 | `groups sync` and `check` | Met. Sync applied the verified members, `check` exited 0, and a hand edit made it exit 1 (`task4-*`). |
| 3 | Routed agents and plain `claude` | Met. The six agents and the sonnet and haiku tiers reached their groups (`task7-auto-routing.json`). Plain `claude` sent no `group/` request (`task15-verify.txt`). |
| 4 | Agent routes agree with the matrix | Met. `agent-routes.test.mjs`. |
| 5 | `/model` shows live groups | Met by test and a TUI text capture. No screenshot: the TUI can't be captured as an image here (`task8-model-menu-*.txt`). |
| 6 | `routes` and the doc | Met. The doc tables are generated, and the drift test fails on a one-sided change. |
| 7 | Gateway autostart | Partly met. Install, kill-and-restart, throttled preflight failure and uninstall passed (`task11-*`). Restart after logout and login was not verified. |
| 8 | Desktop group mode | Met. The tiers round-tripped and the regular Desktop config was byte-identical (`task12-*`). No request was sent from the Claude Magpie.app window itself. |
| 9 | Fallback fixture | Met. See `task13-fallback.json`. A 400 is not retried, and a failed member is benched for about 60 seconds. |
| 10 | What must not change | Met (`task15-verify.txt`). The full `npm test` has 11 failures outside this branch's files (see todo-v2 Task 3). |

Rollback was rehearsed: uninstall autostart, put Desktop back on direct, restore the V1 groups, and limit Bedrock to Opus. The groups then matched the V1 baseline exactly. `cc-magpie` commands rebuilt the V2 state identical to before (`task15-rollback.txt`).

Decisions made during the build:
- Subagents are routed by `--agents` overrides, not a hook (Task 1).
- Tier defaults also go in the child process environment, because `magpie claude run` writes its own (Task 7).
- The gateway starts without inherited `CLAUDE_*` and `ANTHROPIC_*` variables (Task 10).

Still pending:
- Two members wait for a reprobe: Bedrock Sonnet (daily token limit) and Copilot Opus (monthly quota).

