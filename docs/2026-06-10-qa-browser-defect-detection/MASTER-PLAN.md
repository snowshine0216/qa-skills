# MASTER-PLAN — qa-browser-test Phase 1 Defect Detection (Plan A)

**Mode:** plan
Project type: non-web   <!-- pure Node ESM library modules + vitest; no browser surface → post-ship verifier is /verify, not /qa -->
**PR shape:** A   <!-- per-item PRs; no --rollup in invocation -->
**Items:** 1 (N=1, degenerate loop)

## Branch strategy

- Base (protected, no merge opt-in): `main`
- Synthesized feature branch: `autodev/qa-browser-defect-detection-feature` (cut off `main`)
- Item sub-branch: `claude/qa-browser-defect-detection-001` (cut off the feature branch)
- Item PR: `claude/qa-browser-defect-detection-001` → `autodev/qa-browser-defect-detection-feature`
- Final PR (Phase 3, opened not merged): `autodev/qa-browser-defect-detection-feature` → `main`

`main` is protected and the invocation contained no opt-in ("merge to main" etc.), so autodev opens the final PR and leaves it for the user to land. URL recorded to `final-pr.md` at close-out.

## Per-mode skill skips (plan mode)

| Phase | Skill | Status in this run |
|-------|-------|--------------------|
| spec | `superpowers:brainstorming` | ⏭️ SKIPPED — user authored the plan; `items/001-spec.md` is an inferred stub |
| grill | `grill-with-docs` | ⏭️ SKIPPED — plan mode never grills user-authored content (`items/001-grill.md` does not exist) |
| plan | `superpowers:writing-plans` | ⏭️ SKIPPED — user-provided plan copied verbatim to `items/001-plan.md` |
| impl | `superpowers:subagent-driven-development` | RUNS (Sonnet) — ENTRY dispatch |
| drift | in-prompt logic (no skill) | RUNS (Sonnet) |
| ship | `/ship` (orchestrator-direct) | RUNS — opens PR + docs + inline review |
| verify | `/verify` (non-web branch of post-ship XOR) | RUNS (Sonnet) — `items/001-verify.md` |
| pr-review | `/code-review` on the open PR | RUNS (Sonnet) — `items/001-pr-review.md` |
| fix | triage subagent (Sonnet) | RUNS only if a post-ship verdict FAILs |
| merge | `gh pr merge --squash --delete-branch` | RUNS after pre-merge gate |

## Loop exit contract (item 001)

Three post-ship verdicts must be PASS / PASS-WITH-NITS:
- `items/001-verify.md` (non-web — `/verify`)
- `items/001-review.md` (captured inline by `/ship` steps 8+9)
- `items/001-pr-review.md` (`/code-review` on the open PR)

Plus `items/001-drift.md` PASS and `items/001-ship.md` present. `items/001-grill.md` does NOT exist (plan-mode skip). No retry budget — environmental stops only.

## Environment notes

- Test runner: vitest 3.2.4 (`npx vitest run <file>`); repo `npm test` also runs bash + bats suites.
- `gh`, `/ship`, `/code-review`, `/verify` all confirmed available.
- Orchestrator shell node is v20.20.2; plan targets Node 22+ but the modules use only v20-safe APIs (`URL`, `node:crypto`, `node:fs/promises`). Impl subagent should `nvm use` if an `.nvmrc` pins 22.
