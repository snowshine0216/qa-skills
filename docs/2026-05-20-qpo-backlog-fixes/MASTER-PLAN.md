# MASTER-PLAN — execution plan for QPO backlog

**Mode:** backlog. All canonical autodev phases apply per-item (brainstorming → writing-plans → branch → implement → ship → QA + review → triage-fix → merge).

## Per-mode skill skips

None — backlog mode runs the full pipeline per item.

## Branch strategy

- **Feature branch (synthetic):** `autodev/qpo-backlog-fixes-feature` (cut off `main`, already pushed).
- **Per-item sub-branches:** `claude/qpo-backlog-fixes-001` … `claude/qpo-backlog-fixes-006`, each PRing into the feature branch.
- **Merge target:** feature branch (NEVER `main`). At end of run, the feature branch is left open for the user to inspect; manual approval will land it on `main`.

## Phase adaptations for this repo

| Phase             | Adaptation                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| brainstorming     | Run normally for each item (Opus subagent).                                                                                                         |
| writing-plans     | Run normally (Opus subagent). Plans must reference exact files, exact validator rules, exact test files to add or update.                           |
| implement         | `superpowers:subagent-driven-development` with Sonnet. Each item is implemented in one sub-branch; co-changes within a single item batch into one commit. |
| ship              | `gstack-ship`. Opens PR into the feature branch (not `main`).                                                                                       |
| QA                | **Adapted:** `gstack-qa` does not fit (no webapp). The QA subagent runs `cd skills/qa-plan-orchestrator && npm test`, plus an adversarial check defined per item. PASS iff vitest is green and the adversarial check holds. |
| review            | `superpowers:requesting-code-review` (Sonnet) — focus on validator consistency, prompt regressions, FP-style adherence.                            |
| triage-fix        | Standard contract: loop exits only when QA=PASS AND review has zero blockers.                                                                       |
| merge             | Squash-merge into feature branch after pre-merge guardrail confirms base is the feature branch (not `main`).                                       |

## Execution order

Strict sequential: 001 → 002 → 003 → 004 → 005 → 006. Each finishes (merged into feature branch) before the next starts. This avoids merge conflicts in the small surface area (one or two files dominate each item).

## Final validation

After 006 merges into the feature branch:

1. Run the full vitest suite in `skills/qa-plan-orchestrator/`.
2. Run an end-to-end qa-plan-orchestrator dry-run for BCED-4819 (this is the user's stated downstream goal — captured outside autodev's item loop).
3. If the BCED-4819 run halts, pause autodev's final-validation, isolate the failure, file it as a follow-up backlog item or hot-fix the feature branch directly.

## Cost budget

6 items × (~3 subagent dispatches per item: plan + impl + QA/review/fix) ≈ 18-22 subagent runs. Estimated 1-2M tokens. Acceptable.
