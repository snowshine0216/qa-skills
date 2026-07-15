# MASTER-PLAN — qa-browser-test coverage-contract v2

**Mode:** spec (N=1)
**Project type:** non-web (Node.js ESM skill under `skills/qa-browser-test`; vitest + bash tests, no browser UI in the changed code) → post-ship gate is **Verify** (`/verify`), NOT `/qa`.
**PR shape:** A (per-item PR). N=1, so exactly one PR for the feature.
**Feature branch:** `claude/worktree-from-main` (the isolated worktree the user created off `origin/main` for this work).
**Base branch for the feature PR:** `main` — **PROTECTED**. Autodev opens the PR and leaves it for the user; it does NOT auto-merge (no explicit "merge to main" opt-in this turn).
**Item sub-branch:** `codex/qa-browser-test-coverage-contract-v2` (name from the approved plan's `Implementation branch:` line), cut from the feature branch.

## Authoring phases

- **spec** — pre-completed ⏭️. `items/001-spec.md` = the approved plan-template design doc (user authored & approved).
- **grill** — pre-completed ⏭️ (user explicitly said "do NOT grill, brainstorm, or redesign the locked decisions"). Not auto-invoked.
- **plan** — RUN via `superpowers:writing-plans` (Opus). Expands the approved 10 tasks into an executable TDD implementation plan faithful to the locked decisions. → `items/001-plan.md`.

## Post-ship quality gates (per the autodev contract)

drift → ship (PR) → (verify ‖ pr-review) + inline review from /ship → fix loop → (merge gate, but stop before merging to protected `main`).

## Verification (from the approved plan, authoritative)

1. Skill vitest suite green.
2. Repository regression suite green (root `npm test`).
3. BCIN-8337 real-plan manifest assertions (77 sources; 244 browser + 3 unsupported units; 48 declaring scenarios / 54 deduped members; 143 master + 101 secondary logical units; exact fixture binding + check id per master value).
4. BCIN-8171 real-plan manifest assertions (59 sources; 62 browser + 5 unsupported; 20 declaring / 22 lines; 73 raw / 70 deduped members; dup warnings don't duplicate checks).
5–10. Granular-progress, failure, review-exhaustion, compatibility, `git diff --check`, and NUL-byte pins (see plan §Verification).

## Model selection

- plan subagent: **opus**
- implement / drift / verify / pr-review / fix subagents: **sonnet**
- orchestrator (this session): session default, no override.

## Notes / decisions likely to change

- The plan §Verification step 1 says `cd skills/qa-browser-test && npm test`, but the skill has **no** `package.json`; tests run from repo root (`npm test` → vitest + bash). The plan subagent must resolve the exact per-skill test command (likely `npx vitest run skills/qa-browser-test` from root) and record it. Non-locked — mechanical.
- If the implement phase proves too large for a single autodev item's review surface, the fallback is to split item 001 into per-task sub-items — but only with an explicit note here; default is one feature branch / one PR.
