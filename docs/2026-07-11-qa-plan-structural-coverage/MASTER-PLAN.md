# MASTER-PLAN — qa-plan-orchestrator structural coverage

**Mode:** spec
**Project type:** non-web  (CLI/skills monorepo — post-ship verifier is `/verify`, never `/qa`)
**PR shape:** A  (per-item PRs; no `--rollup` in the invocation)
**Feature branch:** `spec/qa-plan-orchestrator-structural-coverage` (pre-existing, non-protected — sub-branch PRs land here; NEVER main)
**Run dir:** `docs/2026-07-11-qa-plan-structural-coverage/`
**Branch prefix:** `claude/qa-plan-structural-coverage-` (sub-branch for item 001: `claude/qa-plan-structural-coverage-001`)

## Per-mode skill skips

| Phase | Disposition |
|-------|-------------|
| spec (brainstorming) | ⏭️ pre-completed — user authored the spec; copied verbatim to `items/001-spec.md` |
| grill | ⏭️ pre-completed — user grilled 2026-07-10 (15 resolutions inline; ADR 0012/0013/0014/0015 + CONTEXT.md already written). Orchestrator MUST NOT auto-invoke grill. |
| plan | RUNS — Opus `superpowers:writing-plans` reads `items/001-spec.md` → `items/001-plan.md` (ENTRY POINT) |
| impl | RUNS — Sonnet `superpowers:subagent-driven-development` |
| drift | RUNS — Sonnet in-prompt drift check |
| ship | RUNS — `/ship` (PR + docs + inline review captured to `items/001-review.md`) |
| qa | ⏭️ n/a — non-web project (XOR: verify runs instead) |
| verify | RUNS — `/verify` → `items/001-verify.md` |
| pr-review | RUNS — `/code-review` on the open PR → `items/001-pr-review.md` |
| fix | RUNS — triage loop until all 3 post-ship verdicts PASS / PASS-WITH-NITS |
| merge | RUNS — `gh pr merge --squash --delete-branch` into the feature branch (Mode A) |

## Workflow rules locked for this run

- Item order: N=1 (001 only). The plan sequences rollout ①–⑥ internally as phases/milestones with per-step commits.
- Model contract: authoring (plan) = Opus; execution (impl/drift/verify/pr-review/fix) = Sonnet. Every Agent() dispatch declares `model=` explicitly.
- Merge gate requires: `001-plan.md` + `001-drift.md` (PASS) + `001-ship.md` (PR URL) + `001-verify.md` (PASS) + `001-review.md` (PASS/PASS-WITH-NITS) + `001-pr-review.md` (PASS/PASS-WITH-NITS). Grill verdict absent-OK (⏭️ spec mode).
- Feature branch stays OPEN at run end — user lands it into main themselves (protected-branch rule; no opt-in given).
- TDD per repo CLAUDE.md; tests in dedicated test folders; vitest.
