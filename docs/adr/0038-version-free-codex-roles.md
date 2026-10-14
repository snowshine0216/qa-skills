# Codex roles are version-free; cost is measured by model family

Amends ADR 0029 for Codex only. Codex role files used to pin exact models
(`gpt-5.6-terra` for the sonnet tier, `gpt-5.6-sol` for opus), so every model
upgrade needed a repo-wide bump and the pins were already stale (operators run
`gpt-6.1-sol`). Terra is also more expensive than sol. We decided:

- `.codex/agents/*.toml` omit `model` and declare only `model_reasoning_effort`
  per tier: opus → high, sonnet → medium, haiku → low. Codex resolves the model
  from the spawn call, then the operator's `[agents]` default subagent model,
  then the parent session.
- Terra is deprecated. Cost is measured from the parent-attested dispatch
  receipt, which names the model that actually ran; any `gpt-<version>-sol` or
  `gpt-<version>-luna` is accepted and grouped by family, terra is rejected.
  Without a receipt the dispatch stays unmeasurable, as before.

Claude/Copilot `.agent.md` tier pins and Grok parent-inherit are unchanged. The
frozen `tools/cdt-recovery` implementer contract keeps its exact pin.

## Considered Options

- Pin each tier to a current version (sonnet → `gpt-6-luna`, opus →
  `gpt-6.1-sol`) — rejected: brings back repo-wide bumps on every upgrade.
- Keep the role-file pin as the measurement source (ADR 0029's reason for
  rejecting inheritance) — rejected: the receipt already outranks the role file
  and records the real model; a role-file pin only records intent.

## Consequences

- Per-tier model choice on Codex is lost; luna can only be chosen for all
  subagents at once through the operator's Codex config.
