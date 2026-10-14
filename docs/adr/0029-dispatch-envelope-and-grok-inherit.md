# Spawn envelope is `dispatch`; Grok children inherit the parent session

Scripts emit `SPAWN_MANIFEST:` and stop. The parent dispatches. The request
wrapper used to be named after a retired product (`openclaw`); the canonical
key is now `dispatch`. Claude/Copilot still pin `haiku`/`sonnet`/`opus` on
`.agent.md`, and Codex maps those tiers to effort only, with no model
(amended by ADR 0038). Grok has no equivalent slugs and no spawn-time thinking-effort field,
so a Grok child uses the parent session's model and thinking effort (pass
`grok-4.5`/`grok-4.6` only when that is the parent slug; never a Claude or
Codex pin). Identity-gate measurability on Claude/Codex is unchanged.

## Considered Options

- Strip every role pin and inherit on all runtimes — rejected: reopens
  unmeasurable cost on Claude/Codex (BCIN-8194 P4b).
- Fourth `.grok/agents/` tree with no `model:` — deferred unless live Grok
  still applies a Claude pin after the parent passes the parent slug.
