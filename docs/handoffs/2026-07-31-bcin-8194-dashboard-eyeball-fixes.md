# Handoff — BCIN-8194 dashboard-eyeball fixes

## Goal

Fix every validated finding from the BCIN-8194 exhaustive dashboard audit under the staged plan in `docs/superpowers/plans/2026-07-31-bcin-8194-dashboard-eyeball-fixes.md`, while preserving the blocked evidence run and withholding the final integration-to-main merge.

## Stage status

- Plan: `docs/superpowers/plans/2026-07-31-bcin-8194-dashboard-eyeball-fixes.md`
- Just closed: **Stage 6 — Integrated regression and rerun readiness** (PR #589, squashed into `codex/bcin-8194-dashboard-eyeball-fixes` as `b20d7211`)
- Milestone met: every scoped suite, both ratchets, and the repository gate pass on integration; the Arm A/Arm B procedure now requires an explicitly recorded finalized Arm A run ID.
- Remaining: root reconciliation inspects and merges final integration PR #590; do not merge it here.
- Integration branch: `codex/bcin-8194-dashboard-eyeball-fixes` (worktree kept at `/Users/xuyin/.codex/worktrees/cbeb/qa-skills`)

## Branch + PR

- Branch: `codex/bcin-8194-dashboard-eyeball-fixes`
- Stage 1 PR: [#584](https://github.com/xuyin_mstr/qa-skills/pull/584) — merged
- Stage 2 PR: [#585](https://github.com/xuyin_mstr/qa-skills/pull/585) — merged
- Stage 3 PR: [#586](https://github.com/xuyin_mstr/qa-skills/pull/586) — merged
- Stage 4 PR: [#587](https://github.com/xuyin_mstr/qa-skills/pull/587) — merged
- Stage 5 PR: [#588](https://github.com/xuyin_mstr/qa-skills/pull/588) — merged
- Stage 6 PR: [#589](https://github.com/xuyin_mstr/qa-skills/pull/589) — merged
- Final integration PR: [#590](https://github.com/xuyin_mstr/qa-skills/pull/590) — open against `main`, intentionally not merged

## Environment & ports

- Node.js 25 via the repository runtime; run tests from `/Users/xuyin/.codex/worktrees/cbeb/qa-skills`.
- Focused Stage 4 gate: see the Stage 4 coverage map in the implementation plan.
- Full gate: `npm test`
- Preserve the Stage 3 synthetic fixture; no live environment was needed for its dashboard proof.
- Stage 6 post-merge commands: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/`; `npx vitest run tools/run-dashboard/ lib/run-trace/`; `npm run ratchet:qpo`; `npm run ratchet:trace`; `npm test`.

## Done (with evidence)

- [x] Phase-specific fan-out manifests and immutable Phase 5 review/refactor material paths — evidence: Stage 1 focused gate, 14 files / 233 tests passed.
- [x] Retry recovery fails closed on mixed legacy artifacts, partial cached outputs, incomplete archival, and orphaned reconciliation transactions — evidence: three pre-landing reviewers reported no remaining P0/P1.
- [x] Recovered review rounds align artifacts, cache, lifecycle/cost attempt, invocation, declared I/O, and duplicate-candidate sidecars — evidence: `output/verification/bcin-8194/s1/artifact-tree.md`.
- [x] Phase 5b reconciled filenames advance metadata and Phase 6 consumes only an accepted reconciled baseline — evidence: acceptance-marker integration and disk-recovery tests.
- [x] Stage 1 remained green after merging current `origin/main` (`092d6120`, VERSION `0.15.85.0`) — evidence: 1,343 Vitest files / 16,445 tests; 12 isolation suites; 133 Bats tests; 13 cleanup checks.
- [x] Stage 1 merged into the integration branch — evidence: PR #584, squash commit `3c1794b4`.
- [x] Collapse decisions now use stable semantic identity, preserve exact recorded feedback, and fail closed when a legacy accept cannot prove the same member set — evidence: Stage 2 focused gate, 55 files / 671 tests.
- [x] P0/P1 collapse mechanisms now require quoted locator proof from frozen evidence, while taxonomy aliases normalize before coverage joins — evidence: live Phase 5a invented-proof regression and Stage 2 focused gate.
- [x] Phase 0.5, 2.5, and 7 failures now persist halt artifacts, failed steps, terminal state, and blocking issues without misclassifying spawn signals — evidence: `output/verification/bcin-8194/s2/phase-halts.md`.
- [x] Stage 2 passed the full repository gate and an independent clean P0/P1 re-review — evidence: 1,346 Vitest files / 16,468 tests; 12 isolation suites; 133 Bats tests; 13 cleanup checks.
- [x] Stage 2 merged into the integration branch — evidence: PR #585, squash commit `3646570d`.
- [x] Material Phase 0, 4b, 4c, 4.5, 5a, 5b, 6, and preservation outputs now resolve through producer-owned contracts and refresh artifact lookup on terminal producer paths.
- [x] Dashboard reports failed-step reasons, provisional decisions, safe/redacted flag values, priority-budget diagnostics, advisories, task-read failures, and timestamp-correct terminal phase state.
- [x] Artifact lookup discovers nested draft and root preservation sidecars with the producing phase, while direct artifact responses remain byte-faithful and emit exactly one application-layer `nosniff` header.
- [x] Stage 3 passed its focused gate (53 files / 1,138 tests), full repository gate (1,349 Vitest files passed / 16,501 tests passed; 12 isolation suites; 133 Bats tests; 13 cleanup checks), and an independent clean P0/P1 re-review — evidence: `output/verification/bcin-8194/s3/dashboard-truth.md`.
- [x] Stage 3 merged into the integration branch and its focused gate passed again after merge — evidence: PR #586, squash commit `7239fe0e`, 53 files / 1,138 tests.
- [x] Wiki retrieval now filters stopword noise, requires substantive overlap, retains rejected-article diagnostics, and visibly penalizes same-feature prior output without hard exclusion.
- [x] Phase 1 now persists one structured retained/excluded Jira key inventory before fan-out, with explicit-key parsing that rejects AC/TC labels and run-id fragments; unresolved backtests halt before dispatch while normal runs retain degraded seed coverage.
- [x] Mutable Jira evidence and code-adjacency changes now carry cutoff provenance; post-cutoff and unproven rows are quarantined without content, and the backtest recall golden contains 18 retained changes with `PR-24100` excluded through post-cutoff `BCIN-9168`.
- [x] The analog gate now consumes the live Linked Key Inventory table through the shared structured parser.
- [x] Stage 4 passed its focused gate and full repository gate — evidence: `output/verification/bcin-8194/s4/evidence-quality.md`; 50 files / 537 tests; 1,353 Vitest files / 16,518 tests; 12 isolation suites; 133 Bats tests; 13 cleanup checks.
- [x] Stage 4 merged into the integration branch and its focused gate passed again after merge — evidence: PR #587, squash commit `3abb3394`, 50 files / 537 tests.
- [x] Phase 4a fragments now run the real exact-depth/label/setup validators before assembly; poison repair archives only rejected shards and preserves clean cached siblings.
- [x] Phase 4a usage is carried in structured exact/estimated sidecars, declared and costed per shard without contaminating plan Markdown or double-counting the assembled parent.
- [x] Design vocabulary comes only from structured CT assertions; XF top-400 selection ranks by source priority/frequency before deterministic serialization, and successful non-empty audits persist `reservoir_status: ok`.
- [x] Phase 4c filters similar-title pairs by the unchanged same-subcategory/surface/iterated-dimension/executable-shape licence before dispatch; BCIN-8194 and BCIN-8337 read-only benchmarks are recorded in `output/verification/bcin-8194/s5/phase4-contracts.md`.
- [x] Scenario-count and provisional-Figma instructions now match the actual grammar/provenance contracts.
- [x] Stage 5 passed its focused gate and full repository gate — evidence: 33 files / 240 tests; 1,354 Vitest files / 16,540 tests; 12 isolation suites; 133 Bats tests; 13 cleanup checks.
- [x] Stage 5 merged into the integration branch and its focused gate passed again after merge — evidence: PR #588, squash commit `f643c6bb`, 33 files / 240 tests.
- [x] Every stage's scoped suite passed in a clean process — Stage 1: 14 files / 237 tests; Stage 2: 52 / 619; Stage 3: 53 / 1,140; Stage 4: 50 / 537; Stage 5: 33 / 240.
- [x] Stage 6 A1 and A2 passed before and after merge — 49 files / 565 tests and 53 files / 1,140 tests respectively; both QPO and trace ratchets are clean.
- [x] The integrated repository gate passed before and after the Stage 6 squash merge — 1,354 Vitest files passed / 1 skipped; 16,540 tests passed / 12 skipped; 12 isolation suites; 133 Bats tests; 13 cleanup checks.
- [x] Synthetic dashboard evidence proves declared input/output, prompt/manifest recovery, named output attribution, failed and skipped reasoning, terminal phase truth, and run diagnostics — evidence: `output/verification/bcin-8194/s6/dashboard/`.
- [x] The Arm B procedure no longer infers the newest run directory. It requires the exact recorded Arm A run ID, verifies that run owns `qa_plan_final.md`, and rejects a provisional Arm A baseline.
- [x] Stage 6 merged into the integration branch — evidence: PR #589, squash commit `b20d7211`.
- [x] A release-state pre-push run exposed a load-sensitive workbook determinism regression: workbook properties were pinned but OOXML member timestamps were not. A TDD regression now pins every member to the requested creation time; the focused run-trace suite passes 47 files / 998 tests.

## Remaining (ordered)

- [x] Open the final integration PR to main without merging it — evidence: PR #590; root reconciliation owns final inspection and merge.

## Deviations

- Stage 1 expanded beyond the four initial review findings because repeated pre-landing passes reproduced linked P1s in trace/cache round alignment, Phase 6 reconciled baselines, and orphan reconciliation recovery. Each was handled in TDD order before the stage closed.
- Stage 2's repeated pre-landing review found and closed six linked P1 identity/grounding/state bugs, including legacy accept widening, alias override of explicit semantic IDs, live Phase 5a mechanism validation, unrelated-phase recovery, and the early Phase 2.5 routing halt.
- Concurrent resumes of the same run remain unlocked. This is explicitly preserved in `TODOS.md` for a safe claim/lock boundary with stale-lock recovery.
- The stage branch carried no release bump. Current main had already shipped `0.15.84.0` and `0.15.85.0`; the next unique release is reserved for the final integration PR.
- The integration branch was fast-forwarded to current `origin/main` before PR #584 was published, then all post-merge checks were rerun.
- Stage 6's integration-only file allowance was used once after the final PR opened: a real pre-push failure reproduced the existing OOXML timestamp race, so the writer-boundary fix and regression were added before final handoff.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Never mutate `output/qa-plan-orchestrator/BCIN-8194/runs/20260731T052706Z-a69402a8`; it is immutable audit evidence.
- Preserve the two collapse decisions and the exact fallback rationale text `no rationale supplied`; do not invent rationale or evidence references.
- Arm B remains forbidden until a new Arm A finalizes and passes all four dashboard checks.
- `output/verification/bcin-8194/s1/artifact-tree.md` is intentionally force-tracked although `output/` is normally ignored.
- `output/verification/bcin-8194/s2/phase-halts.md` is likewise intentionally force-tracked.
- `output/verification/bcin-8194/s3/dashboard-truth.md` and its synthetic fixture are likewise intentionally force-tracked.
- `output/verification/bcin-8194/s4/evidence-quality.md` is likewise intentionally force-tracked.
- `output/verification/bcin-8194/s5/phase4-contracts.md` is likewise intentionally force-tracked.
- `output/verification/bcin-8194/s6/dashboard/` and its Stage 6 fixture are likewise intentionally force-tracked.
- Stage PRs target `codex/bcin-8194-dashboard-eyeball-fixes`, carry no per-stage release bump, and are squash-merged one stage at a time.

## Next command to run

```bash
git fetch origin main
gh pr view 590 --json mergeable,mergeStateStatus,statusCheckRollup,baseRefOid,headRefOid
```
