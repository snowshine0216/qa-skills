# Implementation plan for Magpie QA routing

[Usage guide](../../reference/magpie-routing.md) · [Requirements and routing matrix](../SPEC.md) · [Task checklist](todo.md)

## Approach

Run an opt-in, loopback-only pilot. Use Magpie for provider accounts, proxy configuration, model allowlists where supported, and ordered provider fallback. Use the QA dispatcher for deterministic stage selection. Land read-only and fixture runs before routing a workflow that can write to Jira or GitHub. Use a separate Claude Desktop launcher for the Cowork pilot. [Magpie routing groups](https://usemagpie.ai/docs/routing-groups) · [Magpie and Claude Desktop](https://usemagpie.ai/docs/claude-desktop)

## Run the local pilot

The pilot listens on `127.0.0.1:3445`. Its providers and sign-ins live under `~/.config/qa-skills-magpie-pilot/`, separate from the normal Magpie profile. Start it in the foreground with the repository launcher when the port is free. The launcher checks the pilot Claude subscription proxy against the current Claude Code settings before it starts Magpie. If the direct setup changes, reconcile the pilot's Claude subscription proxy with that source before restarting.

```bash
node lib/magpie-routing/cli/serve.mjs
```

To open the same pilot in the native Magpie desktop app, use the desktop mode from the repository root. It uses the same proxy check, configuration directory, loopback address, and Code Mode setting.

```bash
node lib/magpie-routing/cli/serve.mjs --desktop
```

In Magpie, open **Providers** to inspect accounts, proxies, and model access. Open **Routing** to inspect or edit the groups and their fallback order, and **Usage** to see which provider served a request. Opening Magpie from the Dock uses the regular profile. Keep agent-wide changes in the **Agents** view separate from the pilot, since choosing a model there writes the agent's default settings. [Magpie setup](https://usemagpie.ai/docs/start) · [Routing groups](https://usemagpie.ai/docs/routing-groups) · [Profile location in Magpie 0.1.4926](https://github.com/yetone/magpie/blob/v0.1.4926/internal/appdir/appdir.go)

Keep the process serving the pilot running while a QA session uses it. If a desktop update or handover leaves port `3445` without a listener, restart with `node lib/magpie-routing/cli/serve.mjs` and retry the request. The normal Magpie instance uses a separate port and configuration.

Use a separate pilot session for each explicit QA stage. The selector prints the intended group. The launcher requires the group in the pilot catalog before it starts Claude and sets that group's model for the stage and its subagents. Point scheduled dispatch only at routes verified for both the lead and each named worker.

```bash
node lib/magpie-routing/cli/route.mjs qa-wdio-author author
node lib/magpie-routing/cli/run.mjs qa-test-plan draft
node lib/magpie-routing/cli/run.mjs automation-review synth
```

Choose an approved QA stage first and use the existing skill and manifest rules inside the session. An approved locator or interaction dispatch uses `approved-locator` or `approved-interaction` for `qa-wdio-fix-jobs`. An assertion change still requires its existing approval. The resolver and smoke tests preserve the scheduler's existing launch path.

## 1. Establish the provider connections

| Connection | Pilot setup and proof |
| --- | --- |
| Claude subscription | Verify the discovered account or sign in from the Magpie provider editor through the existing Claude Code subscription proxy. At gateway start, resolve the effective proxy from that existing setup and check what Magpie will apply to the subscription account. Magpie uses account settings before provider and global settings. Set Code Mode in the gateway process environment, verify both proxy inheritance and Code Mode in the Claude child, and probe Opus, Sonnet, and Haiku. [Claude subscription bridge](https://github.com/yetone/magpie/blob/v0.1.4926/docs/subsystems/claude-subscription-bridge.md) |
| Bedrock through the company gateway | Use `https://claude-gw.microstrategy.com` as the upstream. If it exposes Anthropic Messages, register a custom Anthropic-compatible provider using the documented base path and its approved authentication. Confirm the upstream model ID for Opus 5.5, credential renewal behavior, and the existing network path. Prove Opus 5.5 at high and medium before making it the first member of both pools. [Magpie custom relay setup](https://usemagpie.ai/docs/relay) |
| GitHub Copilot | Use the intended seat. If it needs device sign-in, select its existing proxy in the Magpie sign-in UI and use the browser's existing network setup. Verify Opus 5.5 is entitled for that seat, the exact ID `copilot/claude-opus-5.5`, and which efforts the seat actually supports. Use explicit pilot model allowlists and test rejection of other Copilot models through direct requests and auto-discovered groups. Keep Copilot out of the pilot if those checks fail. [Magpie Copilot setup](https://usemagpie.ai/docs/copilot) · [GitHub model availability](https://docs.github.com/en/copilot/reference/ai-models/supported-models) |
| Codex | Preserve the current `model_provider` selection in the regular Codex config. Use the intended Codex/ChatGPT account in Magpie and its existing network path. Verify `codex/gpt-6.2-sol` and medium/high independently. If a stage needs the Codex client instead of GPT through Claude Code, use an isolated pilot config and prove the same role tools and outputs. [Magpie Codex setup](https://usemagpie.ai/docs/codex-models) |
| Claude Desktop Cowork | Add the separate macOS launcher after Claude subscription probes pass. Confirm the pilot model picker exposes subscription Opus, Sonnet, and Haiku, and set those aliases for Desktop's Code tab. Test without changing the regular Desktop profile. [Magpie and Claude Desktop](https://usemagpie.ai/docs/claude-desktop) |

Record baseline comparisons locally using provider labels and pass/fail fields. Include the effective proxy or direct access, bypass behavior, relevant CA handling, each account's intended login path, and the Magpie settings the pilot could touch. Compare the actual network hop for a benign request to the existing provider route. Use Magpie's account or provider settings to mirror that route. Test a required proxy outage in isolation and verify the provider becomes unavailable. A different egress route or an unverified proxy blocks that provider from the pilot. The browser sign-in page uses the browser's network settings. [Magpie sign-in proxy behavior](https://github.com/yetone/magpie/issues/1663) · [Claude Code network configuration](https://code.claude.com/docs/en/network-config)

Keep the existing direct Claude Code subscription profile or launcher as the authoritative proxy source. Loading its effective proxy and CA settings for the subscription account may require a launch-time guard because Claude user settings and Magpie account settings have different precedence. Prefer native inheritance where it can be proven. If Magpie requires an account-level proxy, derive it from the existing setup and check for mismatch at startup. Keep the check scoped to the Claude subscription and report only whether the paths match. [Claude subscription bridge](https://github.com/yetone/magpie/blob/v0.1.4926/docs/subsystems/claude-subscription-bridge.md) · [Claude Code network configuration](https://code.claude.com/docs/en/network-config)

The company gateway URL is enough for planning. For setup, reuse an existing approved gateway credential or sign-in if available. If the gateway requires a key, enter it locally in Magpie's provider editor. Share only the authentication method or the name of the existing credential profile. Keep credential values out of chat, repository files, shell arguments, and run evidence. [Magpie provider setup](https://usemagpie.ai/docs/start)

For the initial gateway smoke test, use the installed `magpie serve` entry point with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` in its environment once the pilot settings and startup checks are prepared. Verify `magpie status --json` reports the intended loopback listener and inspect the bridge child's flag without dumping its environment. Verify the same startup environment if the pilot later moves to a persistent service. [Versioned bridge source](https://github.com/yetone/magpie/blob/v0.1.4926/internal/gateway/claude_subscription.go#L1328)

## 2. Prove routes before wiring skills

- Validate a small benign chat and a tool-call round trip on each provider with the relevant client. Use an image input for judge and a browser evidence fixture for hand checks. Confirm requested and served model, effective reasoning effort using the route trace or provider-side evidence, and the actual account. Keep provider IDs and credentials local.
- Define separate ordered groups for Opus high and Opus medium, and explicit routes for the allowed Sonnet/Sol combinations. Set `routing=order` and trial `stays=turn` so a tool-call turn keeps its affinity and a new turn can try the primary again. Pin the requested effort per member. Magpie can map unsupported effort to a nearby level, so only include exact-effort members in these groups after a successful probe. Select verified concrete model IDs throughout. [Magpie routing groups](https://usemagpie.ai/docs/routing-groups)
- Test provider failure using pilot-only fixtures or isolated unavailability. Cover Bedrock success, Bedrock → Copilot, Bedrock and Copilot → subscription, and exhaustion. Test the eligible Sol fallbacks separately. Preserve normal workflow recovery for invalid packets, permission errors, and browser failures. Review Magpie's actual fallback classifications in the pilot before relying on them.
- Start `qa-wdio-author` with the selected group in a launch-scoped Claude Code session. The launcher must preserve the regular CLI, its proxy settings, and Code Mode. Verify Claude's shell cloud-provider switches at launch. A Bedrock-native CLI switch can bypass Magpie, so scope any gateway-specific environment handling to the pilot process. [Claude Code through Magpie](https://usemagpie.ai/docs/claude-code-models)

## 3. Wire skills at their existing boundaries

- Use the `qa-wdio-author` analyze and author dispatches first. Verify both `qa-wdio-planner` and `implementer` receive Opus high even if role defaults differ. Exercise the existing plan approval and resume behavior with fixtures.
- Route `automation-review` by role and scheduled session purpose. Judge, synth, hand, and approved fix already have distinct dispatch identities. The scheduled review session can dispatch both judge and synth, so set routes for both worker roles. Keep the scheduler's existing top-level `claude -p` launcher and its tool, permission, and MCP flags. Route scheduled Sol requests through Magpie from Claude Code. Any native Codex dispatch belongs in a separate active Codex session using the repository's existing role dispatch contract. Prove how the pilot passes a route to each worker while preserving prompt text, tool availability, per-role permissions, and expected result files. Keep hand checks sequential. Route Session C file/Jira preparation independently. [Automation review dispatch contract](../../../skills/automation-review/SKILL.md#at-spawn_manifest) · [Codex dispatch contract](../../reference/codex-subagent-dispatch.md)
- Route `qa-wdio-fix-jobs` from scope and approval state. Existing `approved-draft` mode is limited to locator and interaction changes. A suspected assertion change becomes an explicit proposal or enters the standard hard-diagnosis flow. A separate approval for each assertion change still applies. [Fix workflow and approval contract](../../../skills/qa-wdio-fix-jobs/SKILL.md#assertion-and-risky-changes-need-explicit-approval-hard-rule)
- Apply the remaining matrix by declared stage. Start `qa-test-plan` with its default and an explicit merge-scope route. Keep the approved execution route across its normal browser steps, then select Opus for defect write-up. Pass the build-inclusion and Jira routes to their agent stages while preserving their existing CLI calls. Use the standalone `strategy-test` routes by explicit selection.
- Track skill and stage, requested route, served provider/model/effort, outcome, and fallback reason in existing run evidence where possible. Model and effort stay unknown when the runtime does not report them. Preserve existing task metrics contracts if receipts or task code change. Keep file paths, prompts, credentials, and provider account identifiers out of any shared export.

## 4. Roll out and rehearse rollback

Pilot `qa-wdio-author` with a fixture contract, then `automation-review` judge, synth, and hand with frozen inputs. Verify Cowork and the remaining QA routes after the first successful rollout checkpoint. Enable scheduled routing only after the interactive route and role behavior match. For rollback, disable the pilot dispatch configuration, let active runs finish, and stop the pilot gateway. Remove its Desktop launcher and revert its Magpie groups, keys or model restrictions, account-proxy overrides, and launch settings using the captured baseline. Compare the original client and Magpie settings and verify their entry points before declaring rollback complete. [Magpie and Claude Desktop](https://usemagpie.ai/docs/claude-desktop)

## Setup checks before rollout

- Confirm the company gateway's client protocol, authentication method, and Opus 5.5 model ID. The other providers can be verified independently.
- Verify the proposed Sol effort defaults against the account and keep the confirmed Bedrock-first order for every shared Opus route.
