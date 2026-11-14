# Implementer runs on Claude Opus in Claude Code

## Status

Accepted — 2026-11-14. Amends the implementer clause of ADR 0038.

## Context

The generic `implementer` role told every runtime that only GPT-5.6 Sol/high
may run it. The Codex role pins that model, but the Claude Code mirror declares
`model: opus`, so Claude Code always loads it on Claude Opus. In Claude Code the
role therefore refused every task, and any skill that dispatches `implementer`
at a `SPAWN_MANIFEST:` (for example the qa-wdio-author author stage) could not
finish from a Claude Code session. Routing the work to a different agent type is
not an option: the dispatch receipt's `agent_type` must match the manifest's
`implementer`, so a substitute would either fail the provenance gate or record
false provenance.

## Decision

The implementer accepts exactly two runtime/model pairs: GPT-5.6 Sol/high on
Codex and Claude Opus on Claude Code. Any other loaded model still blocks work
until the parent resolves it.

- `.codex/agents/implementer.toml` keeps `model = "gpt-5.6-sol"` and
  `model_reasoning_effort = "high"`; `PINNED_CODEX_ROLE_MODELS` is unchanged.
- `.github/agents/implementer.agent.md` (mirrored byte-for-byte to
  `.claude/agents/`) keeps `model: opus` and states both pairs.
- Parent-attested receipts record `runtime: "claude"`, `model: "opus"` for a
  Claude Code dispatch, which `validateDispatchReceipt` already accepts.

## Consequences

- Claude Code sessions can complete implementer dispatches without leaving the
  session.
- The packet requirement (`stageId`, `requirementIds`, `ownedPaths`,
  `redTests`, `greenTests`, `nonGoals`) is unchanged; parents still supply it.
- `lib/tests/agentDefinitions.test.mjs` guards the two-pair wording, and the
  existing Codex tests still guard the exact Codex pin.
