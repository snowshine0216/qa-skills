# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Just closed: **Stage 2 — Commit on output, recover silent children, slot-fill, and overlap Stage 5** (PR #776, squashed into `wayfinder/qbt-improvement-clusters` as `354bb91ad`)
- Next: **Stage 3 — Trim Executor preamble and move screenshot hop into orchestrator glue**
  - Milestone: "Every executor still receives one complete task, but unrelated units omit GAP-2607, prompt contracts are compact and non-duplicated, screenshots write only to the pinned Playwright owner and are copied with citation-preserving basenames into canonical scenario/object storage."
- Remaining after that: Stage 4 — Proven-absence registry, capture-failure evidence, and real knowledge-save visibility
- Integration branch: `wayfinder/qbt-improvement-clusters` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`)

## Branch + PR

- Branch: `wayfinder/qbt-improvement-clusters`
- Stage 2 PR: [#776](https://github.com/xuyin_mstr/qa-skills/pull/776) — merged
- Stage 2 squash commit: `354bb91ad9431aed4377cafef7ce1fd11778f9a6`
- Stage 3 branch/PR: not created
- Final integration-to-base PR: none

## Environment & ports

- No app services or ports are required.
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`
- Node: `v25.8.1`
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.

## Done (with evidence)

- [x] Stage 1 remains closed in PR [#769](https://github.com/xuyin_mstr/qa-skills/pull/769).
- [x] Stage 2 output-driven commit, 45-minute/three-attempt recovery, free-slot launch, Stage 5 object/file overlap, distinct lane-account reservation, and generation-scoped managed outputs are merged in `354bb91ad`.
- [x] A1 — output observation/atomic commit/reconciliation: 3 files, 169 tests, exit 0.
- [x] A2 — stall/retry/exhaustion/slot-fill: 4 files, 67 tests, exit 0.
- [x] A3 — Stage 5 overlap boundaries: 4 files, 79 tests, exit 0.
- [x] A4 — skill documentation: 2 files, 41 tests; QBT ratchet clean; full suite exit 0 with 1,955 Vitest files / 22,593 tests, 12 isolation suites, 164 Bats tests, and 13 cleanup checks.
- [x] E1 — user-confirmed synthetic dispatch-pool evidence refreshed against the final tree:
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/test.log`
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/pool-decision.json`
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/run/events.jsonl`
  - Evidence retains `active-sibling`, launches `next-unit`, commits output-mtime timing, and records exhausted attempt 3 as `blocked` with committed-result digests.
- [x] Independent adversarial review ended `CLEAN` after 384 focused tests plus the 429-test A1–A3 matrix.
- [x] Pre-push core hook passed 155 files / 2,712 tests before PR creation.

## Remaining (ordered)

- [ ] Stage 3 Task 3.1: add the closed GAP-2607 relevance gate and compact the one-task prompt/finding/output contract using TDD.
- [ ] Stage 3 Task 3.2: stage screenshots beneath the pinned Playwright owner and copy exact basenames into canonical unit storage during commit.
- [ ] Close Stage 3 with exact A1–A4 gates and prompt-fixture E1 evidence.
- [ ] Complete Stage 4, then run final whole-branch review and open the integration-to-base PR without merging it.

## Deviations

- Stage 2 expanded from output-driven pooling into an explicit generation-ownership fence after adversarial review reproduced late-writer races across canonical promotion, terminal events, resume, reports, v2/v3 ingestion, and check commits.
- All pool-managed serial and parallel children now write `attempts/<generation>/result.json`; serial execution still uses the base session/account. Prepared-batch layout advanced to v2 so active v1 batches fail closed, while inactive historical v1 data remains readable.
- Active lane usernames are persisted as reservation identity, but passwords remain environment-only and never enter ledgers or evidence.
- Legacy direct/manual canonical commits remain intentionally compatible outside managed pools.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Managed output ownership is exact: unit kind, retry identity, declaration path, lifecycle owner, and terminal digest must agree. Do not reintroduce canonical fallback for a managed dispatch.
- Preserve serial concurrency semantics independently from output fencing: an attempt-scoped result path does not imply a `wN` lane or parallel login.
- Keep account identity durable but credentials ephemeral. Reservation evidence may contain usernames; it must never contain passwords.
- Deferred non-blocking hardening is recorded under `TODOS.md` → “QBT pool ownership and account reservations (v0.17.1.23)”.
- The full repository suite takes roughly 14–18 minutes and emits expected negative-path diagnostics such as malformed patches, missing git repositories, and OIDC wait messages.
- Keep using this dedicated worktree; do not remove it during stage transitions.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters && git switch -c wayfinder/qbt-improvement-clusters-s3
```
