# Master Spec — BCIN-7624 Improvement Suggestions

Source: `output/qa-plan-orchestrator/BCIN-7624/improvement_suggestions.md` (10 items) + user's additional ask: "if subagent fails to report the token, use orchestrator to do estimation work".

## Decision summary

All work happens on the existing feature branch `worktree-qa-plan-skill-enhance` (we are inside a worktree). Per-item sub-branches and per-item PRs would be ceremony — instead we group related fixes into focused commits within this branch. The base `main` PR for this worktree already exists / will be opened by user.

## IN scope

| # | Title | Approach | Test type |
|---|---|---|---|
| 1+6 | Capture input tokens / fix `block` source reporting zeros | Add zero-detection fallback in `parseUsageCandidate` — when usage block parses to all zeros, fall through to agent_usage / estimator. Add orchestrator estimation as the final safety net so no stage ends up at `not_reported` when artifact exists. | Unit (vitest, cost-tracker/tests) |
| 2 | phase4a fixture-IDs-in-step-text negative example | Edit `promptBuilders.mjs` phase4a system prompt to add explicit DO NOT use fixture-ID-by-name directive. | Unit (existing promptBuilders.test.mjs) |
| 3 | Dead fixture declarations recur across phase4b/phase6 | Add post-processor in `runPhase.mjs` that strips dead fixture rows from Pre-Requisites table before saving the final draft. Behavior: log which fixtures were stripped, save backup. | Unit (new preRequisitesValidator-companion module) |
| 4 | `accepted-risk` rejected as non-terminal | Strip ` — reason: …` suffix from status cell before set-membership check in `validateCheckpointDelta`. | Unit (existing qaPlanValidators test) |
| 5 | phase5a empty context audit | Add a structured few-shot context audit table to the phase5a system prompt in `promptBuilders.mjs`. | Smoke (prompt text contains few-shot section) |
| 9 | Phase4 E2E missing 3 journey types | Add `happy-path`, `interruption`, `error-recovery` mandatory slot reminders to phase4b prompt. | Smoke (prompt text contains journey directive) |
| 10 | "Verify that" rewrite assertion in phase6 | When phase6 quality delta reports a rewrite that's identical before/after, treat as blocking (not advisory). Validator change in `qaPlanValidators.mjs`. | Unit |

## OUT scope (deferred to SKIPPED.md)

| # | Title | Reason |
|---|---|---|
| 7 | Per-subcategory phase4a generation | Structural rewrite of phase4a runner — out of scope for this fix pass; would require redesign of prompt budget, retry semantics, and partial-output validation. Better filed as a Jira ticket. |
| 8 | phase1 5.9-min runtime investigation | Needs runtime instrumentation + log inspection. Code-only fix cannot determine root cause; defer until instrumentation added. |

## Branch & PR strategy

- Branch: existing `worktree-qa-plan-skill-enhance` (already feature branch)
- Commits: one per logical group:
  1. `fix(cost-tracker): fall back to estimator when usage block reports zero tokens`
  2. `fix(qa-plan-orchestrator): strip reason suffix from accepted-risk status check`
  3. `fix(qa-plan-orchestrator): strip dead fixture rows from Pre-Requisites pre-save`
  4. `fix(qa-plan-orchestrator): tighten phase4a/phase4b/phase5a prompts`
  5. `fix(qa-plan-orchestrator): treat unchanged Verify-that rewrites as blocking`
- No new PR opened by this skill; user will open / merge.

## Acceptance criteria

- All vitest tests in `lib/cost-tracker/tests/` and `skills/qa-plan-orchestrator/scripts/test/` pass.
- New TDD tests for each fix pass.
- No `tokens_source: "not_reported"` rows possible when the artifact file exists.
- `accepted-risk — reason: x` is accepted as a terminal status.
- Pre-Requisites table emitted by `runPhase.mjs` contains zero dead-fixture rows.
