# PROGRESS — qa-browser-test coverage-contract v2

Mode: spec (N=1). Feature branch: `claude/worktree-from-main`. Item sub-branch: `codex/qa-browser-test-coverage-contract-v2`. Base: `main` (protected — PR only, no auto-merge).

## Item status matrix

| id  | spec | grill | plan | branch | impl | drift | ship | verify | pr-review | fix | merge |
|-----|------|-------|------|--------|------|-------|------|--------|-----------|-----|-------|
| 001 | ⏭️   | ⏭️    | ✅   | ✅     | ▶️   | ⬜    | ⬜   | ⬜     | ⬜        | ⬜  | ⬜(protected) |

**Branch decision (N=1):** implementing directly on feature branch `claude/worktree-from-main` (the user's worktree for this work). No separate `codex/...` sub-branch — avoids a redundant sub-PR→feature-branch→main double-PR. One PR into `main` at ship (PR only, no merge).

**Plan:** `items/001-plan.md` written by Opus writing-plans — faithful expansion of the 10 approved tasks with TDD steps + real code anchors. 4 non-blocking human flags recorded in the plan (skill has no package.json → `npx vitest run skills/qa-browser-test`; BCIN real-plan smoke guarded; stage-number vocab; matrixExpansion 'manual' relabeled at v2 layer). BCIN-8337/8171 plan dirs copied into worktree `output/` (gitignored) so real-plan smoke executes.

Legend: ⬜ pending · ▶️ in progress · ✅ done · ⏭️ pre-completed/skipped (with reason) · ⛔ blocked

## Item 001 — approved-plan task ledger (implemented in order inside the impl phase)

| task | title | status |
|------|-------|--------|
| T1  | Shared grammar + structured diagnostics (`planGrammar.mjs`) | ✅ ce5050f9..545c6452 |
| T2  | Stage-2 fixture coverage + exact bindings | ✅ ad3ef26f..954b995c |
| T3  | Immutable coverage execution manifest (`coverage-contract/`) | ✅ f0b6d085..44b941e2 |
| T4  | v2 Markdown projection + parser compatibility | ✅ 45ddfaf2..bbd827ea |
| T5  | Deterministic plan gate + qualitative review | ✅ b3d84651 (Opus review, no fixes) |
| T6  | Check journal, evidence, result schema | ✅ 3550cf33 (Opus review, no fixes) |
| T7  | Scheduler: artifact readiness, parity batching, expansion | ✅ 3903a385 (Opus review, no fixes; carry-forward gap noted) |
| T8  | Three-level progress + final reporting | ✅ 0302799e (Opus review, no fixes; carry-forward gap noted) |
| T9  | Agent mirrors, SKILL.md, glossary, operator UX | ✅ 2e99c213..122ecce1 |
| T10 | End-to-end fixtures + real-plan smoke (BCIN-8337 / BCIN-8171) | ⬜ |

## Log

- 2026-07-15 — Run set up. Worktree `claude/worktree-from-main` off `origin/main`. Approved artifacts (plan, ADR 0024, CONTEXT.md v2 glossary) brought into worktree. Mode=spec, N=1, non-web→Verify, PR shape A. Beginning plan phase (Opus writing-plans).
- 2026-07-15 — Task 4 done (45ddfaf2). `buildTestPlanPromptV2` projects the Task-3 manifest into unit sections keyed by `execution_unit_id` (Coverage depth/Fixture/Depends on/Setup/Checks, `## Unsupported Execution Units`); `parseTestProgress` gained a v2 branch (activated only by the `coverage_contract_version: 2` marker) producing `scenario.checks`/`scenario.setup_steps`, with the v1 branch and `SECTION_KEYS` untouched; `updateCheckBoxById` (progressMdWriter.mjs) and `reconcileChecksById` (progressReconciler.mjs) update/reconcile checkboxes by `check_id`, never by position. 31 new tests (155 across the 4 per-task files); full `skills/qa-browser-test` suite 135 files / 1690 tests green (baseline 1659).
- 2026-07-16 — All 10 implementation tasks complete via subagent-driven-development (fresh Sonnet implementer + Opus/Sonnet reviewer per task). Final counts: skills/qa-browser-test suite 155 files / 1972 tests green. Fixed missing `npm install` in this worktree (setup gap); post-fix repo suite has 19 pre-existing failures 100% confined to skills/qa-plan-orchestrator's xmind-export/golden-oracle benchmark tooling, zero overlap with this branch (confirmed via git diff — zero changes under that skill). Next: final whole-branch review, then drift check, ship (PR), verify, pr-review, fix loop, merge gate (per autodev contract).
- 2026-07-16 — Final whole-branch review (Opus) found 1 Critical: `runTestPlan` never dispatched `buildTestPlanPromptV2`, so a real v2 run would die at the Stage 3/4 gate loop despite every task-level test passing (each v2 test bypassed Stage 3 via direct calls or pre-seeded state). Fixed (bd74edba): additive v2-branch dispatch + new `buildRewritePromptV2`, v1 path byte-identical, new subprocess test drives the real `test_plan` stage and asserts a real 64-char-SHA check_id + v2 section anchors in the emitted prompt (RED→GREEN stash-verified). Re-reviewed by Opus: Approved, 0 Critical/Important, 3 Minor (prompt-size-at-scale watch-item, cosmetic prompt-persona stacking, theoretical stale-manifest edge case — none blocking). Final: 156 files / 1974 tests green. Feature is now genuinely reachable end-to-end in production.

## CLOSE-OUT (2026-07-16)

**Status: COMPLETE — PR #343 open, held for user (protected base, no merge opt-in).**

All 11 per-phase gates satisfied: spec⏭️ · grill⏭️ · plan✅ · branch✅ · impl✅ (10 tasks) · drift✅ · ship✅ (PR #343) · verify✅ · pr-review✅ · fix✅ (all 3 verdicts PASS at exit) · merge✅ (gate ran, correctly HELD — did not auto-merge protected `main`).

- **PR:** https://github.com/xuyin_mstr/qa-skills/pull/343 (`claude/worktree-from-main` → `main`, v0.15.33.7)
- **Tests:** skills/qa-browser-test 156 files / 1980 green; real-plan smoke pins matched exactly; full repo `npm test` green except a pre-existing flake in qa-plan-gap-miner (untouched skill, passes in isolation).
- **Review trail:** 10 per-task reviews + whole-branch Opus review (1 Critical found+fixed: Stage-3 v2 dispatch) + ship adversarial/silent-failure pass (3 P0s found+fixed: atomic manifest write, fail-loud stale-manifest resume, non-silent corrupt-manifest status). Verdicts: review PASS-WITH-NITS, verify PASS, pr-review PASS.
- **Deferred (non-blocking, tracked in TODOS.md):** v2 checkbox reconciliation wiring, fingerprint-gated resume/carry-forward wiring, secondary-canary batching wiring — all built + unit-tested, dormant, cannot produce a false pass (authoritative journal/result path is live). Next integration increment.

**Merge is the user's decision** — the PR is ready; say the word to merge to main.
