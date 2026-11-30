# Claude Code through Magpie

`cc-magpie` opens Claude Code on the isolated Magpie pilot and routes each piece of QA work to a fixed group of models automatically. Plain `claude` keeps using the account selected in CC Switch. The pilot has its own profile under `~/.config/qa-skills-magpie-pilot/` and serves on `127.0.0.1:3445`, apart from the regular Magpie on port 3425.

Design and history: [V1 spec](../2026-11-27-magpie-qa-routing/SPEC.md) · [V2 spec](../2026-11-27-magpie-qa-routing/SPEC-v2-auto-routing.md) · [V2 plan](../2026-11-27-magpie-qa-routing/tasks/plan-v2.md)

## Set up once

From the repository root, with `node`, `magpie` and `claude` on your `PATH`:

```bash
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/lib/magpie-routing/cli/tui.mjs" "$HOME/.local/bin/cc-magpie"
```

Then start the gateway at every login:

```bash
cc-magpie gateway install
```

The pilot's provider accounts must already be set up. The Claude subscription member reuses your normal Claude Code sign-in through the existing proxy, so there is no separate login for it.

## Commands

| Command | What it does |
| --- | --- |
| `cc-magpie [claude args]` | Open Claude Code with automatic routing. Starts the gateway first if it is down. `--resume` and `--continue` work as usual. |
| `cc-magpie routes [--json]` | Show the route rules, the skill and stage matrix, and every group's members, each marked live or missing in the pilot. |
| `cc-magpie groups sync` | Apply the repository's group definitions to the pilot. Only `qa-*` groups are touched, and only verified members are applied. |
| `cc-magpie groups check` | Compare the pilot's groups with the repository. Exits 1 and names each group that differs. |
| `cc-magpie gateway start` | Start the pilot gateway in the background. Does nothing if it already answers. |
| `cc-magpie gateway stop` | Stop the pilot gateway. Refuses to stop anything other than a pilot `serve` on `127.0.0.1:3445`. |
| `cc-magpie gateway status` | Show the gateway, whether autostart is installed, and the log path. Exits 1 when the gateway is down. |
| `cc-magpie gateway logs` | Show the last 200 lines of `~/.cache/qa-skills-magpie-pilot/gateway.log`. |
| `cc-magpie gateway install` | Start the gateway at login and restart it if it stops (launchd). |
| `cc-magpie gateway uninstall` | Remove that launch agent. The gateway can still be started by hand. |
| `cc-magpie desktop groups` | Put Claude Magpie.app's opus, sonnet and haiku tiers on the routing groups. |
| `cc-magpie desktop direct` | Put those tiers back on the Claude subscription models. |
| `cc-magpie desktop status` | Show the three Desktop tiers and which mode they are in. |
| `cc-magpie desktop sync` | Share your skills, agents, rules, `CLAUDE.md` and plugins from `~/.claude` with Claude Magpie.app's Code tab. Safe to run again. |
| `cc-magpie magpie <args>` | Run any `magpie` command in the pilot profile, for example `cc-magpie magpie usage --csv --last 15m`. |

`routes`, `groups`, `gateway`, `desktop` and `magpie` are reserved first words. To send a prompt that starts with one of them to Claude, put `--` first: `cc-magpie -- routes are hard`.

For a fixed skill and stage outside an interactive session, for example a scheduled run, `node lib/magpie-routing/cli/run.mjs <skill> <stage> [-- claude args]` launches Claude on that row's group.

## How a request is routed

Inside `cc-magpie`, the first rule that matches decides the model:

1. **Agent route.** A subagent of one of the types below runs on its group. `cc-magpie` passes each one to Claude with only its model changed; the prompt and tools come from its `.claude/agents/<name>.agent.md` file.
2. **Tier default.** Any other request that names `opus`, `sonnet` or `haiku`, including other subagents, goes to that tier's group.
3. **Main session.** The conversation itself starts on `group/qa-sonnet-high`. `/model` lists each live group with its members and switches to another.

If a route's group is not live in the pilot, the session prints `not routed this session: …` and that agent keeps its file's model. It is never quietly sent somewhere else.

<!-- generated:rules -->
| Layer | Matches | Group | Purpose |
| --- | --- | --- | --- |
| agent | `qa-wdio-planner` | `group/qa-opus-high` | WDIO analysis |
| agent | `implementer` | `group/qa-opus-high` | WDIO authoring |
| agent | `automation-review-judge` | `group/qa-judge` | Review judge and judge repair |
| agent | `automation-review-synth` | `group/qa-sonnet-medium` | Review synth and pattern notes |
| agent | `automation-review-hand` | `group/qa-sonnet-high` | Review hand check and retry |
| agent | `automation-review-fix` | `group/qa-sonnet-high` | Approved locator/interaction fix |
| agent | `wdio-fix-diagnoser` | `group/qa-opus-high` | WDIO fix diagnosis |
| agent | `defect-verify-inclusion` | `group/qa-sonnet-medium` | Defect ticket read and build inclusion |
| agent | `defect-verify-planner` | `group/qa-opus-medium` | Defect confirmation case plan |
| agent | `defect-verify-browser` | `group/qa-sonnet-high` | Defect fix confirmation in the browser |
| agent | `qa-test-plan-drafter` | `group/qa-opus-medium` | Test-plan skeleton draft |
| agent | `qa-test-run-lane` | `group/qa-sonnet-high` | Test-run lane in the browser |
| tier | any other `opus` request | `group/qa-opus-high` |  |
| tier | any other `sonnet` request | `group/qa-sonnet-high` |  |
| tier | any other `haiku` request | `group/qa-haiku` |  |
| main | the main session | `group/qa-sonnet-high` | switch with `/model` |
<!-- /generated:rules -->

### Skill and stage matrix

`run.mjs` and scheduled launches use this table. Each agent route above implements one of its rows, and a test keeps the two in agreement.

<!-- generated:matrix -->
| Skill | Stages | Group |
| --- | --- | --- |
| `qa-wdio-author` | `analyze`, `author` | `group/qa-opus-high` |
| `qa-wdio-fix-jobs` | `hard-diagnosis`, `standard-fix`, `possible-assertion-change`, `assertion-change` | `group/qa-opus-high` |
| `qa-wdio-fix-jobs` | `approved-locator`, `approved-interaction` | `group/qa-sonnet-high` |
| `automation-review` | `judge`, `judge-repair` | `group/qa-judge` |
| `automation-review` | `synth`, `pattern-notes`, `synth-repair` | `group/qa-sonnet-medium` |
| `automation-review` | `hand`, `hand-retry` | `group/qa-sonnet-high` |
| `automation-review` | `file-handoff`, `jira-handoff` | `group/qa-sonnet-medium` |
| `automation-review` | `approved-locator-fix`, `approved-interaction-fix` | `group/qa-sonnet-high` |
| `defect-verify` | `build-inclusion` | `group/qa-sonnet-medium` |
| `defect-verify` | `case-list` | `group/qa-opus-medium` |
| `defect-verify` | `browser-confirm` | `group/qa-sonnet-high` |
| `qa-test-plan` | `draft` | `group/qa-opus-medium` |
| `qa-test-plan` | `regular-scope` | `group/qa-sonnet-high` |
| `qa-test-plan` | `merge-hard-scope` | `group/qa-opus-medium` |
| `qa-test-run` | `execute-approved-plan`, `strategy-browser` | `group/qa-sonnet-high` |
| `qa-test-run` | `defect-write-up` | `group/qa-opus-medium` |
| `build-inclusion` | `prove-merged-pr` | `group/qa-sonnet-medium` |
| `jira-cli` | `search`, `transition`, `evidence-comment` | `group/qa-sonnet-medium` |
| `strategy-test` | `browser` | `group/qa-sonnet-high` |
| `strategy-test` | `hard-authoring` | `group/qa-opus-medium` |
<!-- /generated:matrix -->

### Effort outside Magpie

Inside `cc-magpie`, a group member always runs at its own effort, so the group decides. A plain `claude` session, Copilot or Codex has no groups. There, each routed agent file sets its own `effort:`, and that file setting carries the rule. The orchestrator passes no `model` or `effort` on the call.

| Agent | `model` | `effort` | Stages |
| --- | --- | --- | --- |
| `automation-review-synth` | `sonnet` | `medium` | `synth`, `pattern-notes`, `synth-repair` |
| `automation-review-hand` | `sonnet` | `high` | `hand`, `hand-retry` |
| `automation-review-fix` | `sonnet` | `high` | `approved-locator-fix`, `approved-interaction-fix` |
| `automation-review-judge` | `sonnet` | none, the session's | `judge`, `judge-repair` |

The scheduled sessions (`scripts/scheduled.sh`) launch `claude --effort` with a fixed level per session, `SESSION_EFFORT` in `skills/automation-review/scripts/lib/schedule/sessionTools.mjs`. A and B only dispatch subagents, which set their own effort, so they run at `medium`. C writes the Jira ticket itself (`jira-handoff`) at `medium`. D writes the approved fix itself at `high`.

`agent-overrides.mjs` keeps an agent file's `effort:` in the `--agents` entry it builds for `cc-magpie`. The Codex converter turns it into `model_reasoning_effort` (see [Codex subagent dispatch](codex-subagent-dispatch.md)).

## Groups

Every group tries its members in order (`routing=order`). Effort belongs to each member: a member is always sent at its own effort, whatever the client asks for, which is why Opus high and Opus medium are separate groups. A member marked pending has not passed a live check at that exact effort yet, so `groups sync` leaves it out; `cc-magpie routes` shows the current state.

- **Opus** tries Bedrock, then Copilot, then the Claude subscription.
- **Sonnet and Haiku** try Bedrock, then the Claude subscription. Copilot serves Opus 5.5 only.
- **Codex Sol** appears only as the last member of `qa-judge`, `qa-locator` and `qa-sonnet-sol`, after a whole Claude group. No other route can reach it.

<!-- generated:groups -->
| Group | Members, in fallback order |
| --- | --- |
| `group/qa-opus-high` | `qa-bedrock/claude-opus-5-5:high` → `copilot/claude-opus-5.5:high` (pending) → `claude/claude-opus-5-5:high` |
| `group/qa-opus-medium` | `qa-bedrock/claude-opus-5-5:medium` → `copilot/claude-opus-5.5:medium` (pending) → `claude/claude-opus-5-5:medium` |
| `group/qa-sonnet-high` | `qa-bedrock/claude-sonnet-5-5:high` (pending) → `claude/claude-sonnet-5-5:high` |
| `group/qa-sonnet-medium` | `qa-bedrock/claude-sonnet-5-5:medium` (pending) → `claude/claude-sonnet-5-5:medium` |
| `group/qa-haiku` | `qa-bedrock/claude-haiku-5-5:low` → `claude/claude-haiku-5-5:low` |
| `group/qa-judge` | `group/qa-opus-medium` → `codex/gpt-6.2-sol:medium` |
| `group/qa-locator` | `group/qa-sonnet-medium` → `codex/gpt-6.2-sol:high` |
| `group/qa-sonnet-sol` | `group/qa-sonnet-medium` → `codex/gpt-6.2-sol:medium` |
<!-- /generated:groups -->

To change a group, edit `lib/magpie-routing/groups.mjs`, run the tests, and then `cc-magpie groups sync`. Regenerate the tables on this page with `node lib/magpie-routing/cli/doc-tables.mjs --write`; a test fails if they fall out of date.

## How fallback behaves

Measured on Magpie 0.1.4936 with a fixture of fake providers ([evidence](../../output/magpie-qa-routing/2026-11-27-v2/task13-fallback.json)):

| When a member returns | What happens |
| --- | --- |
| 401 (auth), 429 (quota or rate limit), 503 (down) | The next member is tried. |
| 400 (bad request) | The error goes back to Claude. No other member is tried. |
| Every member failing | Each member is tried up to five times, then the last error goes back to Claude. No model outside the group is ever used. |

A member that fails is skipped for about 60 seconds by every session, then tried first again. Within one turn, tool calls stay on the member that started the turn (`stays=turn`).

Because a 400 does not fall back, a request one provider rejects as malformed fails rather than moving on. The company Bedrock gateway returns 400 for a forced named tool choice, for example.

## See which model answered

```bash
cc-magpie magpie usage --csv --last 15m
```

Compare `requested_model` (the group), `provider` and `served_model` (what answered), and `tries` (fallback attempts). The usage export leaves `effort` empty for Bedrock requests. To see the exact member and effort for one request, read `GET /v1/magpie/route` with that request's `X-Magpie-Session` header. Quota left per provider: `cc-magpie magpie quota`.

## Claude Desktop

**Claude Magpie.app** is a separate Claude Desktop that runs on the pilot; your regular Claude Desktop is not changed. `cc-magpie desktop groups` points its tiers at `qa-opus-high`, `qa-sonnet-high` and `qa-haiku`, and refuses if any of them is not live. The subscription models stay available as extra choices in its menu. `cc-magpie desktop direct` restores the subscription tiers. Desktop gets the tier mapping only, not the per-agent routes.

Claude Magpie.app's Code tab runs Claude Code in its own config folder (the launcher's `CLAUDE_CONFIG_DIR`, normally `~/.claude-magpie-desktop`), so on its own it sees none of your skills or plugins. `cc-magpie desktop sync` links `skills`, `agents`, `rules`, `CLAUDE.md` and the shared `plugins/` files there to `~/.claude`, and copies only `enabledPlugins` and `extraKnownMarketplaces` into that folder's `settings.json`, keeping the `env` and `modelSettings` Magpie writes. It prints one line per item (`linked`, `ok`, `skipped`, `conflict`), never writes inside `~/.claude`, and never replaces a real file or folder: it names it as a conflict and exits 1. Restart Claude Magpie.app afterwards.

Run it again after you enable or disable a plugin in `~/.claude` (the enabled list is copied, not linked), or when Magpie recreates the Desktop folder. A run with nothing to do reports every item `ok` and changes nothing.

## When something goes wrong

- **The gateway is down.** `cc-magpie gateway status`, then `cc-magpie gateway logs`. With autostart installed, launchd restarts it within about 30 seconds. `Magpie pilot gateway preflight failed` means the pilot's Claude proxy no longer matches the one in `~/.claude/settings.json`; fix the pilot's Claude provider proxy and it starts again.
- **"Claude Code is no longer signed in".** Check that the gateway was started by `cc-magpie`, which clears the Claude session variables a host app such as Claude Desktop sets. A gateway started by hand from inside such an app hands those variables to Magpie's Claude bridge, which then rejects your sign-in. `cc-magpie gateway stop`, then `cc-magpie gateway start`.
- **A group shows as missing.** `cc-magpie groups check`, then `cc-magpie groups sync`.
- **Nothing else helps.** `cc-magpie magpie tui` opens Magpie's terminal dashboard on the pilot profile.
