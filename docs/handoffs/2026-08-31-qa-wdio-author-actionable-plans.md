# Handoff — qa-wdio-author actionable plans

## Goal

Close the QPO → `qa-wdio-author` handoff so new runs emit hash-bound automation requirements, mint actionable v2 WDIO contracts with coverage reconciliation and plan-feedback revisions, and prove that on BCIN-9016 without approving authoring.

## Stage status

- Plan: `docs/plans/2026-08-31-qa-wdio-author-actionable-automation-plans.md`
- Just closed: **Stage 6 — Comparative skill evaluation and BCIN-9016 proving run** (PR [#806](https://github.com/xuyin_mstr/qa-skills/pull/806), squashed into `codex/qa-wdio-author-actionable-plans` as `fd276aa3d`)
- Next: none — this was the last plan stage. Remaining is the integration → `main` PR (open it; do not merge it from stage-done).
- Remaining after that: none
- Integration branch: `codex/qa-wdio-author-actionable-plans` (worktree kept at `/Users/xuyin/.codex/worktrees/cd27/qa-skills`)

## Branch + PR

- Integration: `codex/qa-wdio-author-actionable-plans`. This worktree is on the integration branch.
- Stage 6 PR: https://github.com/xuyin_mstr/qa-skills/pull/806 — MERGED (squash) as `fd276aa3d`. Stage sub-branch `codex/qa-wdio-author-actionable-plans-s6` deleted.
- Integration→main PR: https://github.com/xuyin_mstr/qa-skills/pull/807 — **open, targeting `main`, not merged**. Version bump is **v0.17.3.0**. Merged `origin/main` (`2ba5a9fda`, v0.17.2.1) before tests.

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.codex/worktrees/cd27/qa-skills`
- Primary checkout (durable `output/`): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO origin: `/Users/xuyin/Documents/Repository/web-dossier` (`WEB_DOSSIER_ROOT`)
- Library: `pq2sm` → `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`
- Skill snapshot (old baseline, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/skill-snapshot/`
- Proving run (halted, do not `--approve-plan`): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/20260831T045135Z-a63be92d`

## Done (with evidence)

- [x] Stage 1–6 implementation (sidecar, v2 contract, plan-feedback, projection + coverage receipt, docs/dashboard)
- [x] Stage 6 A1–A6 and E1/E2 (see prior handoff)
- [x] Merge `origin/main` into integration (`bf73474f7`) — no conflicts
- [x] WDIO ingest fail-closed on sidecar `plan_sha256` mismatch — 49 targeted tests pass (`0f4f37645`)
- [x] VERSION `0.17.3.0` confirmed by operator (MINOR)

## Remaining (ordered)

- [ ] Integration → `main` PR [#807](https://github.com/xuyin_mstr/qa-skills/pull/807) is open; **do not merge from stage-done**
- [ ] Do **not** `--approve-plan` proving run `20260831T045135Z-a63be92d`

## Deviations

- Per-stage PRs for s1–s5 were not opened; Stage 6 PR #806 landed the whole stack onto integration.
- `parseQaPlan` declaration-order lift (`Risk refs:` before `Applies to:`) was required for real QPO plans.
- Comparative evals graded frozen v1 BCIN-9016 artifacts vs sidecar + v2 six-case fixture / Stage 3 feedback transcript, not a live dual-LLM rerun of the snapshot skill.
- `qa-wdio-planner` is not a Grok built-in type; proving-run analyze used `implementer` with the manifest task verbatim plus a parent-attested Grok dispatch receipt.
- After merge, full `npm test` is red on **pre-existing** `origin/main` failures under Node 22.13.1: CLI subprocesses that assert empty stderr see `ExperimentalWarning: SQLite`, and some QBT Stage 5 tests throw `SESSION_NOT_GONE`. Same two files fail on a detached `origin/main` worktree.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Real QPO plans put `Risk refs:` before `Applies to:`. The Stage 6 parser lift is load-bearing for Library `e2e_candidate` targets.
- Proving-run output lives on the **Documents** primary checkout, not the managed clone `output/`.
- Feedback and approve are mutually exclusive; this run must stay unapproved.
- `npm test` from a Codex/Grok/Claude linked worktree must keep resolving the Documents primary via git-common-dir; do not set `QA_SKILLS_MAIN_ROOT` to a managed clone.
- Node 22.13.1 emits a sqlite experimental warning because `lib/run-trace/grokWorktreeSource.mjs` statically imports `node:sqlite`. CLI matrix tests that require exact empty stderr fail until that import is lazy or Node is 23.4+/25+.

## Next command to run

```
gh pr view 807 --json url,state,baseRefName,title
```
