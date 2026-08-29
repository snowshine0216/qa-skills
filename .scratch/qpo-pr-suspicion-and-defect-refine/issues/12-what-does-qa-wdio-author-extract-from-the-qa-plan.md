# What does qa-wdio-author currently extract from the QA plan?

Type: research
Status: resolved
Blocked by:

## Question

`qa-wdio-author` already requires `--qa-plan` basename `qa_plan_final.md`. The planner (`qa-wdio-planner`) writes `ledger/automation_contract.draft.json`. Today there is no dedicated Automation section on the QPO plan.

What does the skill **actually** read from `qa_plan_final.md` today, and what does it ignore?

Answer from primary sources:

- `skills/qa-wdio-author/` (SKILL.md, `references/automation-contract.md`, `scripts/lib/inputs/`, analyze/planner prompt builders)
- `.github/agents/qa-wdio-planner.agent.md`
- [Which BCED-5250 artifacts are load-bearing for qa-wdio-author?](../../qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md) and [What does automation_plan.md look like?](../../qa-wdio-author/issues/14-automation-plan-shape.md)

Name:

1. Mechanical parsers (e.g. privilege-hide P0/P1) vs free-text planner inference.
2. Whether `EndToEnd` / Core Functional Flows / Scenario Mapping Table are required, optional, or unused.
3. What `selected_cases` / `purpose` / `objects` are filled from.
4. What a dedicated Automation section would have to carry to become load-bearing instead of optional prose.
5. Library-only skip behavior for non-Library plan rows.

Do not design the section. Facts only.

## Answer

Mechanical extract from `qa_plan_final.md` is the path gates plus one body parser (Library P0/P1 privilege-hide → `--ineligible-user`). Everything else is free-text: `qa-wdio-planner` gets the plan **path**, not an inlined body, and writes `selected_cases` / `purpose` / `objects` itself. `EndToEnd`, Core Functional Flows, and the Scenario Mapping Table are unused. A dedicated Automation section would be optional prose unless consume-side code or planner instructions fail-closed when it is missing or disagrees with `selected_cases`. Non-Library rows are not mechanically skipped from `selected_cases`. Author reads the Automation contract JSON, not Selected-TCs markdown.

Findings: [12-what-does-qa-wdio-author-extract-from-the-qa-plan.md](../research/12-what-does-qa-wdio-author-extract-from-the-qa-plan.md) on `research/qpo-wdio-plan-extract` (`740a4f5f`). Copied into this checkout; isolation worktree commit is not in this repo object store.

## Comments

- 2026-08-28: destination amendment dispatched research on throwaway branch `research/qpo-wdio-plan-extract`. Findings land at `.scratch/qpo-pr-suspicion-and-defect-refine/research/12-what-does-qa-wdio-author-extract-from-the-qa-plan.md`.
- 2026-08-28: research returned. Resolved. Isolation worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a04634-fd7b-7bf2-ae14-d7cb4d02fa5d`.
