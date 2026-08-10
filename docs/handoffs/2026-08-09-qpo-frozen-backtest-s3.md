# Handoff — QPO frozen backtest

## Goal

Execute the approved frozen-evidence backtest plan without live-input drift: first
build the recoverable campaign harness, then freeze and review the three cases,
run the measured trials, and publish a digest-bound preliminary report.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Just closed: **Stage 3 — Campaign CLI, isolation, exact gates, semantic archive, and documentation**
  (PR [#690](https://github.com/xuyin_mstr/qa-skills/pull/690), squashed into
  `codex/golden-backtest-handoff` as `9012810c`)
- Next: **Stage 4 — Freeze all three cases**
  - Milestone: "All three cases have complete, reviewable frozen catalogs and a passing `inputs.lock.json`; no plan has been generated."
- Remaining after that: Stage 5 — BCVE-6124 canary; Stage 6 — complete BCVE-6124;
  Stage 7 — complete BCFR-4963; Stage 8 — complete BCED-5432; Stage 9 — final
  campaign report and improvement findings
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)
- Retained Stage 3 worktree: `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills`
  (detached at `5b5bb1a5`; protected Task 7 report remains modified and uncommitted)

## Branch + PR

- Current branch: `codex/golden-backtest-handoff`
- Stage 3 PR: [#690](https://github.com/xuyin_mstr/qa-skills/pull/690) — merged
- Merge commit: `9012810c7818bda3071265549088eb98190a8e81`
- Released workstream version: `0.16.43.0`
- Stage 4 branch to create after a new stage decision: `codex/golden-backtest-handoff-s4`

## Environment & ports

- Node used for Stage 3 verification: `v25.8.1`
- No service or port is required for the fixture campaign gates.
- Fixture commands use
  `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign`.
- Stage 4 is live evidence preparation. Confirm Jira, GitHub, Confluence, Figma,
  and research credentials without printing secrets.
- Canonical authorized Figma URLs are still required before recapturing the six
  BCVE-6124 and two BCED-5432 views.

## Done (with evidence)

- [x] Implemented fixture-backed `prepare`, `verify`, `run`, `resume`, `evaluate`,
  and `report` commands with immutable event/projection state, exact campaign
  coordinates, leases, and explicit recovery.
- [x] Enforced production attempt-local input materialization, validated
  orchestrator receipts, frozen knowledge provenance, workspace isolation,
  no-live boundaries, QPO run binding, durable relay claims, exact-before-semantic
  evaluation, archive independence, reconciliation, and report eligibility.
- [x] Closed the production hard-kill recovery windows for workspace creation,
  authorization, binding, disposal, relay ordinals, event-log torn tails, owner
  reclamation, and same-process pre-start retries.
- [x] Closed the protected-knowledge symlink/escape issue. The final independent
  whole-branch review at `5eccf0e7` reported **READY**, F1-F9 addressed 9/open 0,
  Critical 0, Important 0. Review artifact:
  `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills/.superpowers/sdd/2026-08-09-qpo-stage3-review-remediation/final-whole-branch-rereview-r3.md`.
- [x] Fixed the late pre-landing P0 at `719291d0`: the real
  materializer-to-binding-to-Phase-0 path now persists and validates
  `materialization_receipt_digest`; missing or tampered values fail closed.
  Focused evidence: materializer/runtime/exact 71/71, frozen runtime/Phase 0
  54/54, durable binding 37/37, complete campaign 405/405, docs 24/24.
- [x] Final A1 campaign gate passed 37 files / 413 tests.
- [x] A2 returned `INPUTS_VALID`.
- [x] A3 exited 1 and named the required `--case`, `--lane`, `--trial`, and
  `--attempt` coordinates.
- [x] A4 documentation contract passed 7/7.
- [x] A5 used the explicit human-approved substitute: reduced-concurrency Vitest
  passed 1,664 files / 19,675 tests with 12 skipped, while isolation (12 suites),
  Bats (164/164), and cleanup-strays (13/13) were green. Post-P0 focused gates
  stayed green; ordinary/high-concurrency reruns only reproduced the known
  unchanged `verifyReviewCenterEvidence.test.mjs` timeout cluster.
- [x] A6 `git diff --check` passed before the Stage 3 release commit.
- [x] A7 six-command same-attempt fixture flow reached `INPUTS_PREPARED`,
  `INPUTS_VALID`, `QPO_PAUSED`, `QPO_TRIAL_COMPLETE`, `EVALUATION_COMPLETE`, and
  `REPORT_READY` without live retrieval.
- [x] A8 production no-live and real hard-kill recovery gate passed 14/14.
- [x] Human confirmed the fixture report eyeball evidence at
  `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills/output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md`.
- [x] Human confirmed the operator documentation evidence committed at
  `docs/superpowers/plans/evidence/qpo-stage3-remediation/operator-readme.txt`.
- [x] Version `0.16.43.0`, CHANGELOG, and nonblocking follow-ups were committed at
  `5b5bb1a5`; the pre-push hook passed 135 files / 2,488 tests.
- [x] PR #690 merged into the integration branch as `9012810c`.

## Remaining (ordered)

- [ ] Obtain the new Stage 4 decision and the canonical authorized Figma URLs.
- [ ] Create `codex/golden-backtest-handoff-s4` from the current integration head.
- [ ] Confirm live-source credentials without logging secrets, recapture the
  required Figma views, and run `prepare` until it reports `INPUTS_PREPARED`.
- [ ] Run the Stage 4 input-only verification and stop unless it reports
  `INPUTS_VALID`; confirm no `trials/` directory was generated.
- [ ] Human-review the frozen catalogs, exclusions, zero-match rows, source-family
  coverage, and digest ledgers before committing the compact lock/README/handoff.
- [ ] Stop at `INPUT-LOCK-APPROVAL`; do not begin Stage 5 without approval.
- [ ] Execute Stages 5-9 only through their named stage decisions and stop gates.

## Deviations

- Stage 3 required six implementation/review rounds plus a seventh scoped
  filesystem re-review because successive whole-branch reviews found production
  durability and trust-boundary gaps not exposed by fixture-heavy checks.
- A5 is the user-approved reduced-concurrency Vitest plus the three remaining
  green repository gates, rather than a clean ordinary-concurrency `npm test`.
  Later timeouts remained isolated to the unchanged knowledge-dashboard test.
- The planned responsive benchmark-map eyeball was supplemented by the committed
  operator-readme evidence used for final human confirmation.
- A pre-landing real materializer-to-Phase-0 integration probe found the missing
  receipt-digest P0 after the READY review. The bounded repair at `719291d0` was
  independently scoped and reverified before merge.

## Awaiting human confirmation

- none for Stage 3

## Gotchas & landmines

- Stage 4 performs live evidence capture; Stage 3 fixture credentials and outputs
  are not substitutes for authorized Jira/GitHub/Confluence/Figma/research access.
- Do not generate a plan or create `output/plan-quality/golden-backtest-v1/trials`
  during Stage 4.
- Do not accept an incomplete source family silently. Every family must be frozen
  or explicitly justified N/A, and every retained non-defect key needs a search row.
- The known knowledge-dashboard timeout cluster is concurrency-sensitive and
  unrelated to the campaign harness. Preserve the approved A5 ruling unless a new
  code change touches that area.
- Nonblocking Stage 3 follow-ups are recorded in `TODOS.md`: subprocess exit/signal
  handling, pause/lease cleanup, reclamation-guard cleanup, regression choreography,
  and splitting the production runtime integration module.
- The protected Task 7 report belongs only to the retained detached Stage 3
  worktree. Do not stage or transplant it into integration.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/b1af/qa-skills && git status --short && git switch -c codex/golden-backtest-handoff-s4
```
