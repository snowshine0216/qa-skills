# Item 006 — qa-refactor subagent (QPO-15)

## Goal

Automate the phase 5a/5b "apply rewrite requests" step. Today, on a `return phase5a` verdict, SKILL.md tells the orchestrator (the parent Claude session driving the skill) to apply fixes directly to the current draft — slow, error-prone, and depends on the human reviewer-of-orchestrator having full context. Introduce a dedicated `qa-refactor` subagent that takes the current draft, review notes, and rewrite requests as input and writes the next-round draft.

## Acceptance criteria

1. New `.github/agents/qa-refactor.agent.md` defining the agent role: edit-only, reads draft + review notes + rewrite requests + (optional) contract references, writes the next-round draft.
2. Mirrored `.claude/agents/qa-refactor.agent.md` so Claude Code can discover the agent natively.
3. SKILL.md step 5b updated to dispatch `qa-refactor` via `runSubagent({ agentName: "qa-refactor", prompt: ... })`. The legacy "orchestrator applies fixes directly" path is documented as a fallback only.
4. The agent definition explicitly forbids modifying `review_notes` / `review_delta` / coverage ledger — those belong to qa-reviewer + orchestrator respectively.
5. The agent emits a `## Refactor Summary` (one bullet per applied fix) to `output_file` so the orchestrator can verify completion before re-running `--resume`.
6. Existing tests pass — no new test added because the agent definition is purely declarative markdown (no code change in runPhase.mjs).

## Non-goals

- Code change in runPhase.mjs to auto-emit a SPAWN_MANIFEST for qa-refactor. The change is documentation-driven; the orchestrator reads SKILL.md's updated step 5b and dispatches the agent itself. A future PR can add the code-driven emission if the doc-driven approach proves unreliable.
- Touching qa-reviewer's agent definition.
- Changing the 3-round budget or the `--resume` cadence.
