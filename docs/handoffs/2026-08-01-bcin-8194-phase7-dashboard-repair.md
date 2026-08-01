# Handoff — BCIN-8194 Phase 7/dashboard repair

## Goal

Repair the Phase 7 execution-contract blockers and all 12 dashboard/run-trace findings from the
blocked 2026-08-01 Arm A, without mutating the evidence run, then prepare the next fresh Arm A.

## Stage status

- Plan: `docs/plans/2026-08-01-bcin-8194-phase7-dashboard-repair.md`
- Closed: execution-contract model, run-trace truth, dashboard evidence, integration verification,
  and independent-review hardening.
- Next: ship the integration branch, then run the replacement Arm A.
- Integration branch: `codex/bcin-8194-phase7-dashboard-repair`
- Worktree kept at: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/bcin-8194-phase7-dashboard-repair`

## Branch + PR

- Branch: `codex/bcin-8194-phase7-dashboard-repair`
- Base: `43a581a7` (`main` / `origin/main` when work began)
- PR: none; branch has not been pushed.

## Environment & ports

- Repository worktree: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/bcin-8194-phase7-dashboard-repair`
- Dependencies: installed with `npm ci` in this worktree.
- No dashboard server or replacement Arm A was started during implementation.
- Frozen-run backup: `/Users/xuyin/Documents/Repository/qa-skills-run-backups/BCIN-8194/20260801-arm-a-rerun-evidence.tar.gz`
  (SHA-256 `3638b2db2b0a8025891b90762ccb71d1e5ade0c2bd1cd96e1ed591b2d1f56628`).

## Done (with evidence)

- [x] Approved design and implementation plan recorded — evidence:
  `docs/superpowers/specs/2026-08-01-bcin-8194-phase7-dashboard-repair-design.md`,
  `docs/plans/2026-08-01-bcin-8194-phase7-dashboard-repair.md`, commit `79424d2b`.
- [x] Non-UI execution targets modeled honestly with tagged route targets; Phase 6 now rejects an
  unresolved target before finalization — evidence: ADR 0028 and commit `a26afe16`.
- [x] P0/P1 dependencies bind to typed strategy-object or environment/manual prerequisites, with
  explicit `none_required` and fail-closed `unbound` — evidence: commit `a26afe16`.
- [x] Browser-test consumption preserves the target and dependency binding under execution-contract
  schema v2 while accepting legacy schema v1 — evidence: commit `a26afe16`.
- [x] Dashboard findings 1–7 and 9 repaired: current Phase 7 halt attribution, actual-read
  `objects_to_create.json`, causal error de-duplication, completed retry-round outputs, Phase 3
  ledger declarations, and exact versioned review/checkpoint inputs — evidence: commit `829fe399`.
- [x] Dashboard findings 8, 10, 11, and 12 repaired: recursive Phase 2 artifact lookup, safe
  clickable paths, resolved historical `return_to_phase`, carried-Figma closure explanation, and
  corrected 18-ID recall documentation — evidence: commit `3c1ada3e`.
- [x] Shadow benchmark and trace-ratchet baseline aligned with typed bindings/new emitter — evidence:
  commit `5bfc81d0`.
- [x] Independent review blockers repaired test-first: explicit API targets remain manual through
  frozen-manifest runtime rehydration; typed alias dependencies remap to physical fixtures; legacy
  halt rows derive phase-specific facts; partial review pairs cannot break tracing — evidence:
  commit `3325ab21`, merge `e2fd8b27`.
- [x] Independent re-review found no Critical or Important findings.
- [x] Focused review regression — 5 files, 246 tests passed.
- [x] Contract execution/finalization regression — 48 files, 855 tests passed.
- [x] Required spine/governance gate — 49 files, 565 tests passed.
- [x] Dashboard/run-trace gate — 57 files, 1,198 tests passed.
- [x] Artifact/dashboard combined regression — 57 files, 1,184 tests passed.
- [x] `npm run ratchet:qbt`, `npm run ratchet:qpo`, and `npm run ratchet:trace` passed.
- [x] Full `npm test` passed with captured exit 0 — JavaScript: 1,386 files passed, 1 skipped;
  16,794 tests passed, 12 skipped; isolation, Bats, and cleanup-strays also passed.
- [x] Shipping preflight rerun against current `origin/main`; the branch is clean and already up to
  date. The first fresh `npm test` invocation hit a transient `cp -Rpc ... ETIMEDOUT` in all five
  `runStageInitStrategyTest` cases; the file immediately passed 5/5 alone, and the second full
  invocation passed with the same 1,386-file / 16,794-test totals and all four repository gates
  green. `npm run ratchet:qbt`, `npm run ratchet:qpo`, and `npm run ratchet:trace` also passed.
- [x] Ship pre-landing reviews completed. The silent-failure review found no P0 and recorded two
  P1 trace-observability gaps: broad filesystem-error collapse in `materializedInputTrace.mjs`,
  and swallowed exact-prerequisite resolution failures in `phaseTrace.mjs`. The code review found
  one P0: Form-B plans skip the classifier and `scenarioDependencyBinding.mjs` converts
  `fixturesRequired=false` into plan-wide `none_required`, so a P0/P1 scenario that needs only an
  account/environment/build/manual prerequisite cannot be bound and may promote as if it needed
  nothing. No push or PR creation occurred after this review finding.
- [x] Ship-review P0 repaired test-first in commit `6429b7a6`: Phase-7 risk-bearing Form-B plans
  request typed dependency classification while retaining `fixture_binding: none_required`;
  explicit or derived typed prerequisites bind, missing/malformed classifier output fails closed,
  and legacy emitter callers retain the no-dispatch Form-B behavior.
- [x] Post-fix focused regression passed: 5 files, 95 tests. `npm run ratchet:qpo`,
  `npm run ratchet:qbt`, and `npm run ratchet:trace` passed.
- [x] Post-fix full `npm test` passed: JavaScript 1,386 files passed, 1 skipped; 16,800 tests
  passed, 12 skipped; isolation, all 133 Bats tests, and all 13 cleanup-strays checks passed.
- [x] Operator confirmed `xuyin@microstrategy.com` as current owner for `api`,
  `workstation_native_editor`, `mobile`, and `manual`, and approved the proposed evidence schemas.
  The exact approved fields are recorded in `drafts/inbox.md` and must be written into the fresh
  run's `context/execution_gate_assignments_BCIN-8194.json`.

## Remaining (ordered)

- [ ] Re-run the ship workflow, push `codex/bcin-8194-phase7-dashboard-repair`, and open its PR;
  no push/PR/base-branch merge has occurred.
- [ ] From the merged revision, mint a new exhaustive Arm A; never resume the frozen run.
- [ ] Inspect every phase using `dashboard-eyeball.md`, finish EYE 1.6, and write a new live-run handoff.
- [ ] Start Arm B only after the replacement Arm A owns a valid final plan and execution contract.

## Deviations

- The approved three-stage implementation gained a fourth integration-test repair stage because the
  full suite exposed a legacy shadow benchmark and a stale trace-ratchet baseline not reached by the
  focused gates. Both were repaired and verified before handoff.
- Independent review added Stage 5 because projection-only tests did not cover runtime rehydration
  of an older frozen pending API unit. The runtime-level regression now proves it stays non-testable
  and non-runnable.
- No fresh Arm A was launched. Shipping and current manual-gate accountability remain separate tasks
  and were not inferred from implementation approval.
- Shipping did not publish the branch because the mandated pre-landing review found a new P0 after
  all existing repair tests passed. The finding is preserved above rather than waived or silently
  folded into the branch without the ship workflow's required operator decision.

## Awaiting human confirmation

- None. The operator authorized the fix, the four route owners/evidence schemas, and merge to
  `main`; continue autonomously unless an external credential or user-only action blocks progress.

## Gotchas & landmines

- Never mutate or resume `output/qa-plan-orchestrator/BCIN-8194/runs/20260801T011742Z-58caaecb`.
- Do not backfill repaired trace rows into old run bytes; prove the repair only with a new run ID.
- Keep the source revision fixed after replacement Arm A starts; record findings instead of patching.
- Reuse only the supplied Figma family. Jira, Confluence, GitHub, sibling-plan, and wiki evidence stay live.
- Phase 7 may write `objects_to_create.json` before a later promotion refusal; the trace now records
  both the initial absent lookup and the materialized read, so the newest fact is `present`.
- Lifecycle attempt and producer material round are different identifiers; output declarations now
  use `*_disk_round`, while lifecycle rows retain the cost-event attempt.
- The executable cutoff baseline is 18 IDs, excluding `PR-23950`, `PR-23969`, and `PR-24100`.
- A full-suite `cp -Rpc` fixture-copy timeout was observed once and did not reproduce in the
  isolated file or the second full suite. Treat a future recurrence as resource/flakiness evidence
  unless the isolated test or changed code proves otherwise; do not hide it from the run ledger.

## Next command to run

```bash
git status --short && git log --oneline -5
```
