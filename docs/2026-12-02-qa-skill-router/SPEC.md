# QA skill router — V1

Status: Implemented. See [verification](VERIFICATION.md).

## Objective

Give QA users one discoverable entry point for finding and starting existing workflows. Support Codex, Claude Code, and GitHub Copilot CLI from the qa-skills checkout. Use one canonical skill with a small route table, following the progressive-loading pattern in [using-agent-skills](https://github.com/addyosmani/agent-skills) and [pstack's poteto-mode](https://github.com/backnotprop/pstack/blob/4b327b30c6506be11d75cecd7a8dcad12f6e7185/skills/poteto-mode/SKILL.md).

The name `qa-workflow` avoids a collision with the existing general-purpose `qa` skill. Repository-local distribution is the initial scope. Other Copilot or Claude surfaces need their own discovery and execution evidence before they are listed as supported.

## User contract

The [canonical routing guide](../../skills/qa-workflow/references/routes.md) covers all current top-level skills. The [design examples](ROUTES.md) show which requests select each workflow. The router loads the relevant instructions on demand.

Users can write “create a test plan for BCIN-1234” in plain chat, or use `$qa-workflow plan BCIN-1234` in Codex and `/qa-workflow plan BCIN-1234` in Claude Code or Copilot CLI. The explicit router entry also accepts natural language. A direct action request with a resolved target can start a route once its downstream skill explicitly opts into that entry. Questions, ambiguous requests, and failure reports get guidance or a focused question. Follow the direct invocation for skills whose contracts require the human to name the individual skill.

## Discovery and handoff

The canonical file is `skills/qa-workflow/SKILL.md`. Use the existing project links in `.agents/skills` and `.claude/skills`. Copilot CLI documents both as project discovery locations, so the plan begins with those links and verifies discovery, precedence, and symlink behavior in a fresh session. Existing Claude global linking goes through `lib/link-helpers.sh`. [Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Claude Code skills](https://code.claude.com/docs/en/skills) · [Copilot CLI skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)

For opted-in routes, use the pstack-style handoff. Read the canonical downstream `SKILL.md`, confirm that its `QA workflow entry` permits the requested action, and follow its workflow with the user's inputs. This works independently of native child-skill invocation, which Claude Code restricts when a skill is explicit-only. When a supported handoff is unavailable, return the exact direct invocation or the repository instructions for that host. Record a fallback on an opted-in route as a compatibility gap. [Claude Code invocation rules](https://code.claude.com/docs/en/skills#control-who-invokes-a-skill)

Keep native campaign discovery restrictions in force, including `disable-model-invocation: true` for Claude Code and Copilot CLI and `allow_implicit_invocation: false` for Codex. The router is discoverable for guidance, and the existing model-callable library skills remain available. Keep direct invocation available wherever the individual skill is registered. The downstream skill owns run state, metrics, and all approvals, including test-plan approval and any external writes. Router discovery and route selection confer no tool permissions. [Copilot CLI frontmatter reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference#skill-frontmatter)

## Acceptance

- A fresh repository session on each named host discovers one `qa-workflow` entry, accepts the host's explicit syntax, and can load the router for a direct QA request or a routing question.
- Both a direct natural-language request and one explicit `qa-workflow` invocation start each opted-in route with the original input on supported hosts. The smoke tests observe the canonical skill and its first gate using fixtures or mocks at external boundaries. Direct-only routes return the exact invocation and target.
- Help, status statements, quoted requests, ambiguous targets, invalid routes, and routes without the required direct invocation leave workflow state and external services untouched.
- Direct child invocation and explicit-only policy still pass the existing contract tests. A run route with an unapproved plan stops at the existing check.
- README shows invocation, supported routes, and the verified host matrix. The router uses the repo's doc-only CLI convention so `bin/qa-skills list` can list it.

## Deferred

Enable routes beyond the primary set as their downstream contracts and host tests are ready. Extending global installation beyond the existing Claude path, publishing a plugin, and changing campaign invocation defaults each need a separate design decision.
