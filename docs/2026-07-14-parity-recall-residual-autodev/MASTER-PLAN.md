# MASTER-PLAN — parity recall residual follow-up

- **Mode:** plan
- **Project type:** non-web (Node.js skills/benchmark repo) → post-ship verifier = `/verify` (XOR `/qa`)
- **PR shape:** A (per-item PR; no `--rollup`). N=1 → one feature-branch PR into `main`, **no merge** without operator approval.
- **Feature branch:** `autodev/parity-recall-residual-followup`
- **Skill skips:** `superpowers:brainstorming`, `superpowers:writing-plans`, `grill-with-docs` (all pre-completed ⏭️ — user authored the plan).

## Downstream gates (unchanged)

branch → impl (`superpowers:subagent-driven-development`) → drift → ship (`/ship`, PR + docs + inline review) → [`/verify` ‖ `/code-review`] → triage-fix → **stop before merge** (operator approval required).

## Item 001 internal structure (plan Tasks 0–11)

The plan's Tasks 0–11 are the vertical red-green-refactor slices inside `001-impl`. Their per-task state,
commit messages, and verification live in PROGRESS.md + WORK-LOG.md. Live-dispatch tasks (8, 10, 11) and
the concurrent-ownership-blocked task (9) are prepared/documented, not fired autonomously — see WORK-LOG.md
"Scope decision".
