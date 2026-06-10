# MASTER-PLAN — qa-browser-test Phase 1, Plan B (parallel-safety contracts)

**Mode:** spec
Project type: non-web   <!-- pure Node ESM library modules (qa-browser-test + strategy-test) + vitest; no browser surface → post-ship verifier is /verify, not /qa (mirrors Plan A) -->
**PR shape:** A   <!-- per-item PRs; no --rollup in invocation -->
**Items:** 1 (N=1, degenerate loop)

## Branch strategy

- Base (protected, no merge opt-in): `main`
- Synthesized feature branch: `autodev/qa-browser-parallel-safety-feature` (cut off `main`)
- Item sub-branch: `claude/qa-browser-parallel-safety-001` (cut off the feature branch)
- Item PR: `claude/qa-browser-parallel-safety-001` → `autodev/qa-browser-parallel-safety-feature`
- Final PR (Phase 3, opened not merged): `autodev/qa-browser-parallel-safety-feature` → `main`

`main` is protected and the invocation contained no opt-in ("merge to main" etc.), so autodev opens
the final PR and leaves it for the user to land. URL recorded to `final-pr.md` at close-out.
GitHub repo: `xuyin_mstr/qa-skills` (from Plan A's PRs).

## Per-mode skill schedule (spec mode)

| Phase | Skill | Status in this run |
|-------|-------|--------------------|
| spec | `superpowers:brainstorming` | ⏭️ pre-completed — user-provided spec copied to `items/001-spec.md` (orchestrator-synthesized from scope + design docs) |
| grill | `grill-with-docs` | ⏭️ pre-completed — user-grilled; orchestrator MUST NOT auto-invoke (`items/001-grill.md` will not exist) |
| plan | `superpowers:writing-plans` | RUNS (Opus) — **ENTRY** dispatch; reads `items/001-spec.md` |
| branch | `git switch -c` | RUNS — cut sub-branch off feature |
| impl | `superpowers:subagent-driven-development` | RUNS (Sonnet) |
| drift | in-prompt logic (no skill) | RUNS (Sonnet) → `items/001-drift.md` |
| ship | `/ship` (orchestrator-direct) | RUNS — opens PR + docs + inline review → `items/001-ship.md` + `items/001-review.md` |
| verify | `/verify` (non-web branch of post-ship XOR) | RUNS (Sonnet) → `items/001-verify.md` |
| pr-review | `/code-review` on the open PR | RUNS (Sonnet) → `items/001-pr-review.md` |
| fix | triage subagent (Sonnet) | RUNS only if a post-ship verdict FAILs |
| merge | `gh pr merge --squash --delete-branch` (sub-branch → feature) | RUNS after pre-merge gate |

## Loop exit contract (item 001)

Three post-ship verdicts must be PASS / PASS-WITH-NITS:
- `items/001-verify.md` (non-web — `/verify`)
- `items/001-review.md` (captured inline by `/ship` steps 8+9)
- `items/001-pr-review.md` (`/code-review` on the open PR)

Plus `items/001-drift.md` PASS, `items/001-ship.md` present, `items/001-spec.md` + `items/001-plan.md`
present. `items/001-grill.md` does NOT exist (spec-mode ⏭️ — absence-OK; PROGRESS shows ⏭️). No retry
budget — environmental stops only.

## Environment notes

- Test runner: vitest (`npx vitest run <file>`); repo `npm test` runs vitest + bash + bash:cleanup.
- Orchestrator shell node = v20.20.2; repo `.nvmrc`/CLAUDE.md target Node 22+. Impl subagent should
  `nvm use` if `.nvmrc` pins 22; use only v20-safe APIs regardless.
- `gh`, `/ship`, `/code-review`, `/verify` confirmed available (used by Plan A).
- Plan A (C-Cap pure logic) is merged on `main` (commit `2139fab4`); Plan B builds on it and must not
  regress it.
- No existing lock library in the repo (`grep` for flock/proper-lockfile = none); Plan B introduces a
  zero-dep lock helper (see `items/001-spec.md` §4.1).
