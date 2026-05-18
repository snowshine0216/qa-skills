# MASTER-SPEC — qa-browser-test shared browser session migration

**Run date:** 2026-05-18
**Target plan:** [`docs/superpowers/plans/2026-05-18-qa-browser-test-shared-session.md`](../docs/superpowers/plans/2026-05-18-qa-browser-test-shared-session.md)
**Feature branch (PR head):** `claude/zen-snyder-495cea`
**PR base:** `main`
**PR strategy:** one PR for the whole plan (user-selected)

> Replaces the prior `MASTER-SPEC.md` from the BCIN-7624 improvement-suggestions autodev run (already merged into main).

## Goal

Replace per-scenario `playwright-cli attach --cdp=chrome` with a single shared, named `playwright-cli` session that the first scenario launches and every subsequent Stage 5/6 unit reuses, so CDP-attach mode can be retired from qa-browser-test.

## Scope classification

The plan is a single sequential TDD chain with 13 tasks. All tasks are part of the same shipped change. Below are the classification decisions for THIS autodev run:

### IN-scope (this run)

| # | Task | Classification | Rationale |
|---|------|----------------|-----------|
| 1 | `deriveSessionName` pure helper + tests | IN | Pure logic. Plan has full code. |
| 2 | `buildSessionBootstrapBlock` helper + tests | IN | Pure logic. Plan has full code. |
| 3 | Inject `QA_BROWSER_PW_SESSION` into scenario manifests | IN | Plan has line-precise edits + tests. |
| 4 | Replace attach copy in scenario prompt with bootstrap block | IN | Plan has line-precise edits + tests. |
| 5 | Wire env + bootstrap into object-creator manifests | IN | Plan has line-precise edits + tests. |
| 6 | Persist `pw_session_name` in `run.json` + post-run cleanup | IN | Plan has explicit code; tests use spawnSync (CWD-aware). |
| 7 | Update qa-browser-test `SKILL.md` | IN | Pure doc edit. |
| 8 | Create `strategy-test/interaction-skills/named-session.md` | IN | Pure doc creation. |
| 9 | Rewrite strategy-test `SKILL.md` quick start, escalation, topic map | IN | Pure doc edit. |
| 10 | Repoint other strategy-test files at `named-session.md` | IN | Pure doc edit. |
| 13 | Run full test suite + lint sweep | IN | Pure verification, no env needed for tests. |

### BLOCKED (needs real environment, skipped with reason)

| # | Task | Why blocked |
|---|------|-------------|
| 11 | End-to-end validation against a real run | Requires live MicroStrategy Library + real `$QA_LIBRARY_DEFAULT_URL` / `$QA_LIBRARY_DEFAULT_PASS` and a real Jira issue's `qa_plan_final.md`. Cannot run autonomously inside this worktree. A human must run Task 11 once credentials are available before merging. Detailed handoff in `SKIPPED.md`. |
| 12 | Retire `cdp-attach.md` | Plan explicitly gates Task 12 on Task 11 success ("Only execute this task after Task 11 succeeds"). Deferred with Task 11. |

### Acceptance criteria for the PR

1. All new vitest files green: `sessionName.test.mjs`, `sessionBootstrap.test.mjs`, `runStage.session.test.mjs`, `objectCreatorBuilder.test.mjs` (or appended section).
2. All amended vitest files green: `scenarioRunner.test.mjs`, `playwrightSkillRef.test.mjs`.
3. Full `npm test` exits 0.
4. `grep -rn "cdp-attach\|attach --cdp" skills/qa-browser-test/` returns 0 hits.
5. `grep -rn "cdp-attach\|attach --cdp" skills/strategy-test/` returns only the still-present `cdp-attach.md` itself (Task 12 gated on env validation).
6. `QA_BROWSER_PW_SESSION` appears in qa-browser-test `SKILL.md` ≥ 3 times.

### Out-of-scope (this run, by plan design)

- Parallelizing Stage 6 scenarios. Plan explicitly notes sequential dispatch is a precondition.
- Migrating non-qa-browser-test consumers of `cdp-attach.md`. Plan limits scope to the qa-browser-test pipeline.
- Adding session-reaper logic for orphaned sessions across runs. Plan documents manual recovery (`close-all` / `kill-all`).

## Subagent dispatch strategy

The plan is deterministic — every code change has its exact target lines and exact code. There is no judgment room that calls for subagent decomposition. Therefore the orchestrator (this Opus session) executes Tasks 1–10 + 13 inline, then dispatches **two Sonnet subagents in parallel** at the end (QA + review) on the final cumulative diff. This minimizes overhead while preserving the autodev-loop's quality bar.
