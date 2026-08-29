# What did the BCIN-9016 plan and GitHub evidence actually omit?

Type: research
Status: resolved
Blocked by:

## Question

Reconstruct the motivating miss from **local artifacts**, not from the operator write-up as authority. Primary checkout:

- Plan run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70/`
- Browser run cited in the write-up: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8/` (if present)

Quote the bytes that show or refute:

1. Surface lock to Library consumption vs `/edit` authoring (`qa_plan_final.md`).
2. Combined “report filter or selector” (or equivalent) vs distinct transitions.
3. Timestamp oracle that accepts any formatted date.
4. `github_traceability_BCIN-9016.md` / `github_diff_BCIN-9016.md` change rows — is react-report-editor PR 1676 present? Which PRs are listed? Any defect-key exclusion?
5. Whether BCIN-9488 or BCIN-9707 appears in `jira_related_issues_BCIN-9016.md` / linked-key inventory.

If a file is missing, say so. Do not fetch Jira live unless the local inventory is absent and the gap cannot be stated. This ticket does not repair BCIN-9016.

## Answer

Promoted BCIN-9016 plan locks every scenario to `Library-Report/consumption`; no `/edit`. Spine + PR-1655 still named the report editor. Combined P1 “report filter or selector”; QBT scenario-10 passed on a consumption view-filter. Happy-path oracles accept any formatted date-and-time. Traceability lists PR-13466, PR-16537, PR-1655, PR-1663 — **no react-report-editor PR 1676**. BCIN-9488 was searched (0 PR matches) and is in the linked-key inventory; **BCIN-9707 is absent**.

Findings: [04-what-bcin-9016-plan-and-github-evidence-omitted.md](../research/04-what-bcin-9016-plan-and-github-evidence-omitted.md) on `research/qpo-bcin-9016-evidence-gap` (`028b76625`). Copied into this checkout; isolation worktree commit is not in this repo object store.

## Comments

- 2026-08-28: charting session dispatched research on throwaway branch `research/qpo-bcin-9016-evidence-gap`. Findings land at `.scratch/qpo-pr-suspicion-and-defect-refine/research/04-what-bcin-9016-plan-and-github-evidence-omitted.md`.
- 2026-08-28: research returned. Resolved. Isolation worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a0462a-93c7-7823-94a6-163dcbedc6d4`.
