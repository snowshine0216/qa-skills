# How does GitHub evidence reach qa_plan_final.md on each generator?

Type: research
Status: resolved
Blocked by:

## Question

Phase 1 GitHub gathering is shared. Consumption is not.

How does a `change_id` / diff shape / missing-test / fallback in `github_diff_*` or `github_traceability_*` become (or fail to become) a scenario, risk, oracle, or QE-visible note in `qa_plan_final.md` on:

- `simplified` (Dynamic-template-v5)
- `comprehensive` (Current QPO pipeline)

Answer from prompts and gates, not operator memory. Name:

1. Whether 4a / v5-analyze lists GitHub artifacts as primary inputs.
2. The Phase 3 `change_id` → `risk_vectors[]` / `change_dispositions[]` gate, and whether v5 has an equivalent.
3. What the promoted plan is required to show for GitHub (metadata header, risk table, scenario mapping, nothing).
4. Whether raw patches are readable downstream or only the prose `github_diff_`.

Do not propose a new section. Facts only.

## Answer

Phase 1 GitHub gathering is shared; consumption is not. Comprehensive 4a drafts from the coverage ledger and does not list `github_diff_*` / `github_traceability_*` as primary inputs; Phase 3 blocks unless every `change_id` maps to `risk_vectors[]` or `no_qa_impact`. Dynamic-template-v5 never runs Phase 3 and has no `change_id` gate. `qa_plan_final.md` has no GitHub metadata header on either generator. Raw patches are optional, non-blocking, and unread by 4a/3. There is no missing-test field.

Findings: [03-how-github-evidence-reaches-the-final-plan.md](../research/03-how-github-evidence-reaches-the-final-plan.md) on `research/qpo-github-to-final-plan` (`230e7933`). Copied into this checkout; isolation worktree commit is not in this repo object store.

## Comments

- 2026-08-28: charting session dispatched research on throwaway branch `research/qpo-github-to-final-plan`. Findings land at `.scratch/qpo-pr-suspicion-and-defect-refine/research/03-how-github-evidence-reaches-the-final-plan.md`.
- 2026-08-28: research returned. Resolved. Isolation worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a0462a-93c5-7d13-a196-e57ef57c2e15`.
