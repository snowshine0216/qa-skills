# Magpie provider integration and QA routing

Status: provider order and proxy inheritance confirmed 2026-11-27. V2 implemented the same day: groups as repository data, automatic subagent routing in `cc-magpie`, and Desktop tiers on groups. See [SPEC-v2-auto-routing.md](SPEC-v2-auto-routing.md) for what changed and [docs/reference/magpie-routing.md](../reference/magpie-routing.md) for current usage.

## Outcome

Use the existing Magpie installation to route QA work by skill and stage. Reuse each account's existing outbound network path, including direct access where applicable. Claude Desktop Cowork uses Magpie as its gateway. Interactive Claude Code and Magpie's Claude subscription bridge both start with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`.

| Capability | Responsibility | Depends on |
| --- | --- | --- |
| Provider connections | Preserve each provider's network path and verify account, model, and effort | Local baseline |
| QA routing | Resolve each supported skill stage to an explicit model or ordered group | Verified provider connections |
| Cowork | Offer Claude subscription Opus, Sonnet, and Haiku in a separate Claude Desktop pilot | Verified Claude subscription connection |

## Requirements

- Keep existing shell, macOS, browser, and agent settings intact. Configure account or provider proxy settings within Magpie to match the existing outbound path. Confirm the browser's login path and Magpie's token exchange, quota, catalog, and model traffic separately where applicable. Keep the agent-to-Magpie hop on loopback. If a required proxy is unavailable, treat that provider as unavailable or stop the route when its approved choices are exhausted.
- The Claude subscription bridge must inherit the effective proxy settings from the existing direct Claude Code subscription setup. Use that setup as the source of truth at gateway launch. Preserve its proxy, bypass rules, and CA settings for the Claude subscription account. If Magpie needs an account-level setting to honor that path, derive it from the existing setup and reject drift before the subscription route goes live. Keep the other providers' proxy settings independent.
- Keep Claude Code's existing Code Mode settings. Start the Magpie gateway process with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` and confirm that exact value in the Claude subscription child process. Test a tool-call round trip through the routed client. Claude Code uses its regular tools at a custom gateway and requires a direct Anthropic connection for its Code Mode interface. [Magpie and Claude Code](https://usemagpie.ai/docs/claude-code-models)
- Use the company Claude gateway at `https://claude-gw.microstrategy.com` for the Bedrock member of the Opus pool. Verify the gateway's client protocol, authentication method, and Opus 5.5 model ID before enabling it. Keep credentials and any credential-bearing proxy URLs local.
- Use Copilot solely for Claude Opus 5.5 within this integration. Allow the exact account model and require the pilot client boundary to reject `copilot/auto`, other Copilot models, and any group that can reach them. Enable the Copilot seat for this pilot once the positive and negative checks pass.
- Keep the existing Codex client profile and sign-in usable. Reuse the intended ChatGPT/Codex account through discovery if it is the right account, or use Magpie's sign-in flow while preserving the source login. Validate `codex/gpt-6.2-sol` at the efforts used by the routes.
- Pilot Cowork through the separate **Claude Magpie.app** macOS launcher. Use the Claude subscription's Opus 5.5, Sonnet 5.5, and Haiku 5.5 as the three pilot choices (V2: `cc-magpie desktop groups` puts the tiers on `qa-opus-high`, `qa-sonnet-high` and `qa-haiku` instead; `desktop direct` restores these). Where the client exposes Code tab tier controls, map `opus`, `sonnet`, and `haiku` to those same subscription models.
- Resolve QA routes from explicit workflow stages, manifest roles, or an explicit operator-supplied stage for manual work. Preserve approval, output, permission, retry, and resume contracts. The route selection governs model requests. Existing Jira, GitHub, Jenkins, and browser commands retain their own network and execution settings.

## QA routing matrix

An arrow gives priority order. Every QA stage that selects the shared Opus pool uses **Bedrock Opus 5.5 → Copilot Opus 5.5 → Claude subscription Opus 5.5**, with effort pinned per route. The Bedrock member goes through the company gateway. Sonnet means Claude subscription Sonnet 5.5. Sol means Codex GPT‑6.2 Sol. Verify each account and exact effort before enabling its route.

| Skill and stage | Route |
| --- | --- |
| `qa-wdio-author`, analysis and authoring | Opus pool, high |
| `qa-wdio-fix-jobs`, hard diagnosis, assertion-change work, and other fixes outside the approved locator/interaction path | Opus pool, high |
| `qa-wdio-fix-jobs`, owner-approved locator or interaction-step changes only | Sonnet medium → Sol high |
| `automation-review`, judge and judge repair | Opus pool medium → Sol medium |
| `automation-review`, synth, pattern notes, and synth repair | Sonnet medium |
| `automation-review`, hand check and hand retry | Sonnet medium → Sol medium |
| `automation-review`, file/Jira handoff | Sonnet medium |
| `automation-review`, approved locator/interaction fix | Use the `qa-wdio-fix-jobs` approved locator/interaction route |
| `qa-test-plan`, regular scope and plan drafting | Sonnet high |
| `qa-test-plan`, explicit escalation to merge hard scope | Opus pool medium |
| `qa-test-run`, execute an approved plan | Sonnet medium → Sol medium |
| `qa-test-run`, defect write-ups | Opus pool medium |
| `build-inclusion`, prove a merged PR landed in the build | Sonnet medium |
| `jira-cli`, search, transition, and evidence-comment work | Sonnet medium |
| `strategy-test`, drive `playwright-cli` on Library, Webstation, or BI Web | Sonnet high |
| `strategy-test`, explicitly escalated hard authoring | Opus pool medium |

The draft proposes Claude subscription as the Sonnet source, Sonnet or Opus first wherever a Sol alternative was requested, Sol medium for judge, hand check, and approved test execution, and Opus medium for defect write-ups. When an approved test run invokes `strategy-test` for browser actions, the enclosing execution stage keeps its Sonnet medium or Sol medium route. An explicitly dispatched standalone `strategy-test` stage uses its own route.

## Acceptance criteria

1. Sanitized before-and-after checks establish the same effective proxy or direct path for every provider, including each active member of the Opus pool and the Claude backend used by Cowork. A startup check proves the Claude bridge uses its existing Claude Code proxy source. A fixture test detects drift, and an isolated proxy-outage test verifies provider failure or fallback to another provider on its own verified path. The direct Claude settings and the subscription bridge retain the Code Mode environment flag after a gateway restart.
2. A request through each configured account proves the served provider, exact model, effective effort where applicable, and compatible tool behavior. Exact-effort routes admit only verified members. A provider or effort that cannot be verified stays out until resolved. The three-member `qa-wdio-author` route is complete once all three pass.
3. Isolated fallback tests prove ordered traversal and exhaustion without substituting unlisted models or replaying Jira, browser, or PR side effects. Dispatch tests cover approved locator-only fixes versus hard diagnosis or assertion proposals, judge/synth role separation, and an approved test-run boundary.
4. Cowork opens through the separate app, lists the three intended choices for the pilot, and completes a benign task on each. A Code tab check confirms the tier mapping where applicable. A rollback rehearsal proves the original Desktop and direct CLI launches still work.

## Local baseline and sources

Magpie `0.1.4926` is installed. The gateway was stopped at inspection. Its local model list includes the Claude subscription's Opus, Sonnet, and Haiku 5.5 entries and `codex/gpt-6.2-sol`. The inspected list did not show Bedrock or Copilot; the installed CLI has a Bedrock preset and a Copilot sign-in flow. A catalog entry establishes availability in the catalog. A live request establishes account access and runtime compatibility. The value of the Code Mode flag is `1` in both the current shell and user Claude settings. Claude's user settings include HTTP and HTTPS proxy keys. The inspected Codex config selects a provider. [Magpie release](https://github.com/yetone/magpie/releases/tag/v0.1.4926)

In this Magpie release, the subscription bridge starts Claude from the gateway's process environment and applies the selected network configuration separately. The bridge may use an account-specific Claude config directory and isolates settings sources. Starting Magpie with the flag set gives the bridge a source for Code Mode independent of Claude's regular settings. Confirm the behavior locally before depending on it. [Versioned bridge source](https://github.com/yetone/magpie/blob/v0.1.4926/internal/gateway/claude_subscription.go#L1328) · [Versioned bridge documentation](https://github.com/yetone/magpie/blob/v0.1.4926/docs/subsystems/claude-subscription-bridge.md) · [Claude Code network settings](https://code.claude.com/docs/en/network-config)
