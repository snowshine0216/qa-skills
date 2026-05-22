# MASTER-PLAN — strategy-knowledge post-Stage-A polish

**Mode:** plan
**Project type:** non-web (Node skill — uses `/verify`, not `/qa`)
**PR shape:** **N/A — no new PR.** The plan's pre-flight context explicitly directs 4 commits onto `autodev/xf-augmentation-feature` (PR #211 branch). The existing PR auto-updates; no separate PR is opened by autodev. This is an in-this-turn user instruction that overrides autodev's default "open PR per item" — protected-branch guardrail still applies (`autodev/xf-augmentation-feature` is unprotected ✓).

## Per-mode skill skips

- `superpowers:brainstorming` (spec) — pre-completed ⏭️ (user authored spec at `docs/superpowers/specs/2026-05-22-strategy-knowledge-post-stage-a-polish-design.md`).
- `grill-with-docs` (grill) — pre-completed ⏭️ (per plan §10 self-review, Q1–Q11 grilling pass already integrated into spec + plan + ADR-0005 draft).
- `superpowers:writing-plans` (plan) — pre-completed ⏭️ (user authored the 28-task plan).

## Branch strategy

- **Working branch:** `autodev/xf-augmentation-feature` — the existing PR #211 branch.
- **No sub-branch.** Plan's pre-flight context explicitly says "push commits directly here; no new PR".
- **Pre-push guardrail:** verify branch is NOT protected (it's `autodev/...`, not `main`/`master` — ✓).
- **Final landing:** PR #211 (already open) gets 4 new commits; user merges it themselves when ready.

## Phase adaptations

| Phase       | Adaptation                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| impl        | `superpowers:subagent-driven-development` Sonnet, executes plan's 28 tasks as 4 commits. Partial-red intermediate commits expected per plan §6 / Q7/B.       |
| drift       | After impl, confirm: 4 commits on branch, scope = {5 cmd files + lib/expectValue.mjs + 7 new tests + extend cmd-compile.target.test.mjs + ADR-0005 + 3 help-text edits}. |
| ship        | Plan Task 28 step 2 (`git push origin autodev/xf-augmentation-feature`) is the ship action. Pre-push verifies branch is unprotected.                          |
| verify      | Non-web: run `/verify` against the 4 new commits' diff. Plan's "Final verification" §1 (full vitest green) + §2 (operator-visible exit-code spot check) is the verify evidence.  |
| pr-review   | Run `/code-review` against the 4-commit diff on PR #211 — parallel with verify.                                                                              |
| triage-fix  | Standard contract: loop exits when verify=PASS + pr-review=PASS / PASS-WITH-NITS. No retry budget.                                                           |
| merge       | Collapses to: confirm 4 commits on origin, all 2 post-ship verdicts PASS, update PROGRESS.md. No `gh pr merge` since PR #211 lands manually by the user.    |

## Commit shape (per plan §1)

| # | Commit message | Tasks    |
| - | -------------- | -------- |
| 1 | `test(strategy-knowledge): red-phase tests for skill-wide argparse hardening` | T1–T8 |
| 2 | `feat(strategy-knowledge): expectValue helper + apply across 5 cmd files + exit-code unification` | T9–T16 |
| 3 | `feat(strategy-knowledge): cross_functional count breakdown in reindex/list summaries` | T17–T22 |
| 4 | `docs(strategy-knowledge): help-text updates + ADR-0005 argparse convention` | T23–T28 |

## Stop conditions

Standard autodev environmental stops only — see `~/.claude/skills/autodev/references/stop-conditions.md`.
