# Handoff — qa-wdio-author generic-v2

## Goal

Generalize `qa-wdio-author` from the BCED-5250 tracer into a contract-driven WDIO author: repository analysis, approved automation contract, optional dynamic binds, then author → local → PR → CI, with honest dashboard traces. Plan: [docs/plans/2026-08-26-qa-wdio-author-generic-v2.md](../plans/2026-08-26-qa-wdio-author-generic-v2.md).

## Stage status

- Plan: `docs/plans/2026-08-26-qa-wdio-author-generic-v2.md`
- Just closed: **Stage 6 — Skill rewrite, regression evals, and BCIN-9122 proving handoff** (PR [#786](https://github.com/xuyin_mstr/qa-skills/pull/786), squashed into `codex/qa-wdio-author-generic-v2` as `57e308d9d`)
- Next: none — this was the last plan stage. Remaining is `/ship` integration → `main` (open that PR; do not merge it from stage-done)
- Integration branch: `codex/qa-wdio-author-generic-v2` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`)

## Branch + PR

- Integration: `codex/qa-wdio-author-generic-v2` at `57e308d9d`. This worktree is on the integration branch.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/778 — MERGED (squash) as `d072a855d`
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/779 — MERGED (squash) as `94866a8c1`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s2` deleted.
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/781 — MERGED (squash) as `93100e262`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s3` deleted.
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/783 — MERGED (squash) as `1a8234640`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s4` deleted.
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/784 — MERGED (squash) as `2a18bb9bd`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s5` deleted.
- Stage 6 PR: https://github.com/xuyin_mstr/qa-skills/pull/786 — MERGED (squash) as `57e308d9d`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s6` deleted.
- Integration→main PR: https://github.com/xuyin_mstr/qa-skills/pull/787 — **open, targeting `main`, not merged**.

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`
- Primary checkout (durable `output/`): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO dest (Documents, stays on `m2021`): `/Users/xuyin/Documents/Repository/web-dossier`
- Env aliases live in `skills/qa-wdio-author/config/environments.json`; repo/CI defaults in `config/defaults.json`
- Run dashboard: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
- Jenkins: `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci` in `skills/jenkins`)
- BCIN-9122 proving run (halted, do not `--approve-plan`): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9122/runs/20260826T100402Z-87c6a8c1` (supersedes `20260826T014221Z-de286737`)
- Analyze SNAPSHOT checkout: `skills/qa-wdio-author/scripts/test/analyze/fixtures/sql-view-checkout/`
- Old-vs-v2 eval workspace (Documents): `skills/qa-wdio-author-workspace/iteration-1/`
- Layout: `docs/agents/skill-layout.md`. Parent orchestrates; spawn `implementer` for code. TDD. Do not edit `.agents/` or `.claude/` skill copies. Agent defs live in `.github/agents/` and are mirrored.
- Two-suite fixtures for local/PR/CI: `loadContractFixture('tc-shape')` (SQL View, base `m2021`, head `codex/bcin-9122-report-sql-view`, `TC81200_1`, `tqmsuser`, pq2sm) vs `loadContractFixture('synthetic-release')` (folder-filter, base `release`, head `codex/feat-syn-folder-filter`, `TC90000_1`, `synuser`). Helper: `localRunSuites()` in `scripts/test/local-run/fixtures/suites.mjs`.

## Done (with evidence)

- [x] **Stage 1** — CLI, contract shell, dual pipeline. Merge `d072a855d` / PR #778
- [x] **Stage 2** — analyze, contract digest, dynamic binds. Merge `94866a8c1` / PR #779
- [x] **Stage 3** — contract-driven authoring. Merge `93100e262` / PR #781
- [x] **Stage 4** — local, PR, CI from the contract. Merge `1a8234640` / PR #783
- [x] **Stage 5** — complete trace, token/cost, dashboard. Merge `2a18bb9bd` / PR #784
- [x] **Stage 6 A1** — `npx vitest run skills/qa-wdio-author/scripts/test tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs lib/run-trace/tests` → **160 files / 1816 passed**, exit 0 (re-run after fixing clock-order in `stageEvidence.test.mjs`)
- [x] **Stage 6 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` → **2 passed**, exit 0
- [x] **Stage 6 A3** — `npm test` **waived** as out of scope (pre-existing, not this rewrite). Issue: https://github.com/xuyin_mstr/qa-skills/issues/785
- [x] **Stage 6 A4** — aggregate_benchmark → `benchmark.json` / `benchmark.md`; v2 **100%**, old **~57%** (printed delta −0.43 because `old_skill` sorts first)
- [x] **Stage 6 A5** — `review.html` at Documents `skills/qa-wdio-author-workspace/iteration-1/review.html`
- [x] **Stage 6 E1** — operator confirmed old-vs-v2 review. Artifact: Documents `skills/qa-wdio-author-workspace/iteration-1/review.html`
- [x] **Stage 6 E2** — operator confirmed BCIN-9122 plan + dashboard (pq2sm, tqmsuser, TC81200_1, empty bindings, plan-unconfirmed, one folded planner call). Artifact: `docs/evidence/qa-wdio-author-generic-v2/s6/bcin-9122-plan-and-dashboard.md`
- [x] **Stage 6 E3** — operator confirmed generic SKILL.md. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s6/skill-review.md`
- [x] Pre-push core suites (Stage 6 push) → **158 files / 2753 passed**
- Merge SHA: `57e308d9d`

## Remaining (ordered)

- [ ] `/ship` on PR [#787](https://github.com/xuyin_mstr/qa-skills/pull/787): bump VERSION/CHANGELOG (integration is still `0.17.1.24`; `main` is `0.17.1.25`), do **not** merge from stage-done
- [ ] Do **not** `--approve-plan` proving run `20260826T100402Z-87c6a8c1` until an operator wants author/local/PR/CI
- [ ] Out of scope: https://github.com/xuyin_mstr/qa-skills/issues/785 (`npm test` hang + serial-fallback + stageTrust + bats allowlist)

## Deviations

- Pipeline is `analyze → plan → bind → author`. Analyze may print `SPAWN_MANIFEST` and exit 0 for `qa-wdio-planner`; plan halt is exit 5; `--approve-plan` attests canonical contract digest, not markdown.
- Empty `binding_requirements` → bind `not_applicable`, no `bind_map.json`. On a plan-halted run, bind stays `not_run` until approve.
- Author artifacts live under `work/` (`spawn_manifest_author.json`, `author.prompt.txt`, `author_spawn_receipt.json`, `author-diff.txt`, `author-validation.json`).
- `driveAuthor` closes only when `evaluateAuthorCompletion` is ok. Missing receipt spawns. Receipt present + gate fail returns `{ fail }` (exit 3) and **does not** continue to local/PR/CI; author stays `in_progress` for `--resume`. `nextAfterAuthor` is the pure continue/spawn/fail seam.
- Mechanical helpers: create `config_path` only when the dest is **absent**. Spec bodies are never generated by helpers.
- Production `confirmAuthor` still defaults `checksOk: true` (real WDIO lint deferred).
- Tracer production modules (`writeScriptFiles`, `renderObjectsJs`, `renderUsersJs`, `authoringTargets`, `tracerTcs`, `planCopy`, `bindRoleUsedBy`, `materializeFixtures`) were **deleted** in Stage 6; BCED proving notes moved to `skills/qa-wdio-author/docs/archive/bced-5250/`.
- Stage 6 A3 (`npm test`) waived with operator approval; tracked as issue #785.
- Completeness fixture `reports llm_call_without_output for a dispatched-only analyze call` now derives end/close timestamps from the analyze `start` event (+1s). Hardcoded `2026-08-26T12:01Z` made the test fail once wall-clock start sorted after that planted end.
- Eval 3 v2 still labels the env **alias** column with the config default while the URL is the custom `library.example.test` value. Graded expectation is the custom URL, which is present.
- VERSION/`CHANGELOG` not bumped on stage PRs. Integration stays `0.17.1.24`; `main` is already `0.17.1.25`. Bump on the integration→main ship.
- Run-record sidebar `effective phase` can lag the ledger on paused/halted fixtures. Ledger dispositions are the authority.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not mint analyze/author tests against Documents `web-dossier`. Use `scripts/test/analyze/fixtures/sql-view-checkout/` (excluded from Vitest as WDIO stubs).
- Durable campaign output is the primary Documents checkout, not this worktree's `output/`.
- Password env is a **name** on `task.role_env`; argv keeps `--params.credentials.password=` empty. Never persist the secret.
- `deriveCallId` uses output basename; planner retries must change the agent label (`analyze-wdio-r${round}`).
- Completeness `llm_call_without_output` only evaluates on finalized/abandoned runs, and only for **ended** cost attempts (planted close timestamps must sort after `beginStage`'s `nowIso()` start).
- Dashboard may mark `qa_plan_final.md` `missing_required` when the QA plan lives outside the run directory. Completeness stays `not_yet_evaluated` until finalize.
- Proving analyze used `WEB_DOSSIER_ROOT` = SNAPSHOT fixture, not Documents `web-dossier`. `run.json` provenance is the Documents checkout because `QA_SKILLS_MAIN_ROOT` points there.
- Edit `skills/` and agent sources under `.github/agents/`. Vitest excludes `.agents/skills` and `.claude/skills`.
- Parent stays orchestrator; spawn an implementer for each bounded slice. Do not commit secrets.

## Next command to run

```
continue from docs/handoffs/2026-08-26-qa-wdio-author-generic-v2.md

/ship integration → main. Bump VERSION/CHANGELOG (integration is 0.17.1.24; main is 0.17.1.25). Open or update the PR targeting main. Do not merge. Do not --approve-plan the BCIN-9122 proving run.
```
