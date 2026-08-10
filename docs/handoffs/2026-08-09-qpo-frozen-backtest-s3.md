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

- Current branch: `codex/golden-backtest-handoff-s4`
- Stage 3 PR: [#690](https://github.com/xuyin_mstr/qa-skills/pull/690) — merged
- Merge commit: `9012810c7818bda3071265549088eb98190a8e81`
- Released workstream version: `0.16.43.0`
- Stage 4 branch created from the integration head: `codex/golden-backtest-handoff-s4`

## Environment & ports

- Node used for Stage 3 verification: `v25.8.1`
- No service or port is required for the fixture campaign gates.
- Fixture commands use
  `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign`.
- Stage 4 is live evidence preparation. Confirm Jira, GitHub, Confluence, Figma,
  and research credentials without printing secrets.
- Jira's parent-ticket `UX Design` remote links supplied the canonical authorized
  Figma sources:
  - BCVE-6124: `https://www.figma.com/design/mNp0lQDETZCpLxQ30VLfG2/BCVE-6124-Release-Google-Map--V1--as-the-new-map-solution-within-the-Strategy-application?node-id=16-100&t=34J4vlXsQG5jLf0d-1`
  - BCED-5432: `https://www.figma.com/design/IkFSFORxVRX9yhvK5YUWzC/BCED-5432--Library--Allow-authors-to-enter-Change-Journal-comments-before-saving-changes-for-Dashbor?node-id=0-1&t=FOjAjZkfulqbVDnJ-1`
- The main worktree `.env` at `/Users/xuyin/Documents/Repository/qa-skills/.env`
  is resolved automatically through `lib/env.mjs`; Jira and Tavily keys are
  present. GitHub CLI authentication and the Confluence CLI profile are usable.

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
- [x] Created the Stage 4 branch and pinned the two Jira-authorized canonical
  Figma URLs in `golden-backtest-v1/campaign.json`, with a focused TDD regression
  test (RED then 2/2 GREEN).
- [x] Production `prepare` emitted `PREPARATION_PENDING` and the approved relay
  manifest at `output/plan-quality/golden-backtest-v1/preparation/capture-manifest.json`.
  It did not generate `trials/`.
- [x] Diagnosed the first live Jira relay failure without fabricating artifacts:
  Stage 3 emits capture requests, but no production code consumes them or renders
  any of the eleven campaign capture families.
- [x] Received approval for the all-family remediation and implemented it TDD-first
  with cheaper worker agents. The production runtime remains manifest-only; the
  dispatched role supplies a normalized provider response, the QPO-owned worker
  validates and publishes one family, and only the Codex parent writes the standard
  dispatch receipt plus output attestation.
- [x] Closed the independent review's five P1 findings: canonical lane-lock and
  manifest compatibility, standard parent receipt ownership, canonical
  request/source/commit binding without answer-set exposure, materialized receipt
  provenance in exact snapshots, and executable E1-E4 evidence. A follow-up fix
  gives BCVE-6124 Google Maps research its own immutable source coordinate.
- [x] Closed four second-review P1s: cutoff-clean Figma N/A is lane-correct,
  BCVE Maps research is query/source/nonzero bound, knowledge is rehashed inside
  fresh-attempt materialization, and relay/source/dependency identity is rebuilt
  from the pinned Git campaign blob. Two further trust-root reviews proved joint
  relay/preparation rewrites and a valid-foreign-commit pin rewrite are rejected
  before publication. The fifth independent rereview reported **READY**.
- [x] Remediation gates A1-A7 and A9 are green. The final complete A6 regression
  passed 48 files / 511 tests; A7 passed 1/1 after deterministic regeneration;
  `git diff --check` passed; and no live campaign `trials/` directory exists.
  The deterministic review artifacts are under
  `docs/superpowers/plans/evidence/qpo-capture-worker/`.
- [x] The first approved live Jira batch was rejected before family advancement:
  same-case lanes produced divergent, incomplete inventories. The root causes
  were agent-interpreted tree membership, offset pagination against Jira's cursor
  search API, and truncated embedded comments. The rejected bytes are preserved
  under `output/plan-quality/golden-backtest-v1/rejected/2026-08-10-jira-incomplete-pre-adapter/`.
- [x] Added a QPO-owned Jira provider adapter with Git-anchored prefetch trust,
  canonical/no-follow output containment, cursor-complete tree search,
  offset-complete bounded comment retrieval, independently recomputed cutoff
  partitions, and exact cross-lane semantics. Seven review P1 probes are closed;
  the final rereview reported **READY**. The complete campaign regression passed
  49 files / 520 tests and no trial was generated.
- [x] The first source-complete BCVE recapture proved both lane payloads identical
  (224 issues; 114 included, 110 excluded, zero unresolved) but exposed a fresh-
  lane `ENOENT` in the adapter. The complete snapshot is preserved as a stale-pin
  audit copy under
  `output/plan-quality/golden-backtest-v1/rejected/2026-08-10-jira-complete-stale-pin-388770dd/`.
- [x] The adapter now creates missing canonical lane directories only after the
  Git-anchored trust check, revalidates every component against symlinks/escape,
  and preserves no-replace publication. Independent rereview reported **READY**;
  focused verification passed 66/66 and the complete regression passed 49 files /
  521 tests.
- [x] A repository-wide `npm test` attempt entered the unchanged interactive OIDC
  browser-login wait and was stopped rather than left running. No test assertion
  failed; the focused and complete campaign regressions above are green. On
  2026-08-10 the human reviewer approved preserving the Stage 3 reduced-concurrency
  repository-gate ruling and proceeding.

## Remaining (ordered)

- [x] Obtain the canonical authorized Figma URLs from Jira's `UX Design` remote
  links and create `codex/golden-backtest-handoff-s4`.
- [x] Obtain and implement the approved architectural capture-worker remediation.
- [x] Human-reviewed the deterministic remediation evidence E1-E4 and reconfirmed
  on 2026-08-10 that live Stage 4 collection may resume.
- [x] Commit the reviewed remediation so the clean-worktree QPO commit pin can be
  created before the first new live relay.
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
- Stage 4 exposed an architectural Stage 3 omission affecting all eleven capture
  families. `prepare` is currently a manifest/receipt coordinator only; neither
  the specialized evidence roles nor the generic frozen-evidence role has the
  QPO-owned provider/renderer promised by the design. A Jira-only workaround
  would fail again at the next GitHub request and cannot produce a valid lock.

## Stage 4 remediation checkpoint

The minimum coherent repair is to add a manifest-request worker plus focused
family adapters under `scripts/lib/frozenEvidence/capture/`, make every relay task
carry its executable command, exact output/receipt/dependency/source contract,
and cover all eleven families with fixture-provider, pagination, truncation,
atomic-write, dependency, and production-safety tests. The production runtime
should remain manifest-only; dispatched roles execute the worker and the parent
dispatch owns receipts.

The architectural remediation was approved and implemented. Its fixture evidence
now drives the real request, worker, family renderers, canonical lane lock,
materializer, exact-source snapshot, production prepare tripwire, and run/resume
receipt boundary. Live evidence collection remains stopped until the required
human eyeball review below; no plan or trial command has run.

## Human confirmation received

- The human reviewer approved the four deterministic remediation artifacts on
  2026-08-10:
  - `docs/superpowers/plans/evidence/qpo-capture-worker/relay-contract-matrix.md`
  - `docs/superpowers/plans/evidence/qpo-capture-worker/fail-closed-dossier.md`
  - `docs/superpowers/plans/evidence/qpo-capture-worker/production-safety.md`
  - `docs/superpowers/plans/evidence/qpo-capture-worker/trial-attempt-provenance.md`
- The human reviewer also approved preserving the Stage 3 reduced-concurrency
  repository-gate ruling. Resume live `prepare` after the remediation commit. Do
  not begin a measured run.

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

## Next action

Commit the reviewed remediation so production preparation can pin a clean QPO
commit, resume the authorized live relays, and run `prepare` until
`INPUTS_PREPARED`. Verify `--inputs-only` reaches `INPUTS_VALID`, confirm no
`trials/` directory exists, review all live catalogs and digests, and stop at
`INPUT-LOCK-APPROVAL`.
