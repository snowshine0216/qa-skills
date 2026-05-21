# Item 006 — Implementation plan

## Files touched

- `.github/agents/qa-refactor.agent.md` (new) — primary agent definition (copilot runtime + Claude Code Agent tool discovery).
- `.claude/agents/qa-refactor.agent.md` (new) — mirror for Claude Code discovery.
- `skills/qa-plan-orchestrator/SKILL.md` — replace step 5b's "orchestrator applies fixes directly" with `runSubagent({ agentName: "qa-refactor", ... })`.

## Steps

1. **qa-refactor agent definition**:
   - Frontmatter: `name: qa-refactor`, `description:`, `model: opus`, `tools: Read, Write, Bash`.
   - Body lists inputs (current_draft_path, review_notes_path, review_delta_path, output_draft_path, journey_synthesis_contract optional), what to do, what NOT to do, output contract.
2. **SKILL.md edits**:
   - Update step 5b to use `runSubagent({ agentName: "qa-refactor", prompt: ... })`.
   - Add a fallback note: "Legacy fallback — only when qa-refactor cannot be dispatched."
3. No code changes in runPhase.mjs. The orchestrator (SKILL.md driver) reads the updated SKILL.md and dispatches the new agent.

## Verification

- `npm test` exits 0 (no code changed; only docs + new agent definitions).
- Manual: SKILL.md step 5b now references `qa-refactor` and the agent definition exists at both paths.

## Adversarial check

A future BCED-4819 dry-run with phase 5a returning `return phase5a` should dispatch `qa-refactor` instead of applying fixes manually. (This is verified by the BCED-4819 end-to-end run downstream of this autodev run — captured in the final-validation step, not in this item.)
