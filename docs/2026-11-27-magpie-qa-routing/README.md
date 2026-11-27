# Claude Code with Magpie

Use `cc-magpie` for a Claude Code terminal session through the isolated Magpie pilot. Plain `claude` continues to use the Claude profile selected in CC Switch. The Magpie desktop app is optional.

## Install the terminal shortcut

From the `qa-skills` repository root, with `node`, `magpie`, and `claude` on your `PATH`:

```bash
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/lib/magpie-routing/cli/tui.mjs" "$HOME/.local/bin/cc-magpie"
```

If `~/.local/bin` is outside your `PATH`, run `node lib/magpie-routing/cli/tui.mjs` from the repo root. The launcher uses the local pilot configuration in `~/.config/qa-skills-magpie-pilot/magpie/`. Provider accounts and groups must already be set up there. See the [pilot setup plan](tasks/plan.md).

## Start Magpie itself

To start the pilot gateway by itself, run this from the repo root in a dedicated terminal:

```bash
node lib/magpie-routing/cli/serve.mjs
```

The gateway serves on `127.0.0.1:3445`. `cc-magpie --magpie-status` shows whether it is running. You can also start a Claude session with `cc-magpie`, which starts the gateway on demand. `magpie autostart` shows the regular desktop app's login setting.

## Start or resume Claude Code

| Command | What it does |
| --- | --- |
| `cc-magpie` | Open the Claude Code TUI through Magpie with Sonnet high. Start the guarded headless gateway on `127.0.0.1:3445` if it is stopped. |
| `cc-magpie --resume` | Choose an existing Claude Code session in the current directory. |
| `cc-magpie --continue` | Resume the most recent Claude Code session in the current directory. |
| `claude` | Open Claude Code with the current CC Switch settings. |
| `claude --model opus --resume` | Choose an existing session and explicitly select native Opus. This is useful when a direct session saved a Magpie `auto/...` model. |

To select the route for a different QA stage, use its skill and stage explicitly from the repository root. See the [routing matrix](SPEC.md#qa-routing-matrix) for the model policy.

```bash
node lib/magpie-routing/cli/route.mjs qa-wdio-author author
node lib/magpie-routing/cli/run.mjs automation-review synth -- --resume
```

The stage launcher checks that its group is present in the pilot. See the [rollout status](tasks/todo.md#pilot-status-on-2026-11-27) for groups still waiting on a provider check.

In `cc-magpie`, `/model` lists each available QA group once. Default selects QA Sonnet High. Additional groups, including Opus, appear when enabled in the pilot. For a fixed QA skill and stage route, use the explicit stage launcher above. [Claude Code model selection in Magpie](https://usemagpie.ai/docs/claude-code-models)

## Inspect Magpie in the terminal

| Command | What to look at |
| --- | --- |
| `cc-magpie --magpie-status` | Whether the pilot gateway is running and which port it uses. |
| `cc-magpie --magpie-settings` | The pilot's Magpie settings. |
| `cc-magpie --magpie providers` | Provider connections and the models they expose. |
| `cc-magpie --magpie groups` | The available routing groups. |
| `cc-magpie --magpie group qa-locator` | The members and fallback order of one group. |
| `cc-magpie --magpie models` | The current Magpie model catalog. |
| `cc-magpie --magpie tui` | Magpie's interactive terminal dashboard. |
| `cc-magpie --magpie quota` | Remaining allowances and reset times reported by providers. |
| `cc-magpie --magpie quota copilot` | Copilot allowance and reset information. |
| `cc-magpie --magpie usage --last 15m` | Recent model traffic through the pilot. |
| `cc-magpie --magpie usage --csv --last 15m` | Per-request provider, served model, effort, and fallback attempts. |

`cc-magpie --magpie` runs the following Magpie arguments in the pilot profile. Bare `magpie` commands use the regular profile, whose usual gateway port is `3425`. Account credentials live in local Magpie state.

For the exact provider behind a route, compare the `requested_model`, `provider`, and `served_model` columns in the usage export. The `tries` column records fallback attempts. Quota visibility depends on what each provider reports.

### Claude Desktop Code

Use these commands to inspect the model mapped to each Code tier in the separate **Claude Magpie.app** profile:

```bash
cc-magpie --magpie claude-desktop opus
cc-magpie --magpie claude-desktop sonnet
cc-magpie --magpie claude-desktop haiku
```

Values beginning with `group/` select a routing group. Values beginning with `claude/` select the Claude subscription directly through the gateway. After a Desktop request, check the usage export for the provider that served it. A group can resolve to the Claude subscription through fallback.

## Recover from an app or gateway timeout

If the desktop app hangs or a desktop handover leaves the pilot without a listener, run `cc-magpie --resume` to start or reuse the headless pilot. The guarded start checks the effective Claude subscription proxy and sets Code Mode on the gateway process. It reports a preflight failure if the proxy settings have drifted.

When the desktop app is available, `node lib/magpie-routing/cli/serve.mjs --desktop` opens the same pilot profile from the repo root. Use **Providers** for accounts and network settings, **Routing** for groups, and **Usage** for served-model history. The terminal stage launcher applies the repository's exact skill and stage mapping. [Magpie desktop settings](https://usemagpie.ai/docs/start) · [Magpie routing groups](https://usemagpie.ai/docs/routing-groups)
