# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Open: **Stage 2 — Commit on output, recover silent children, slot-fill, and overlap Stage 5**
  - Milestone: "Stage 5/6 commits structurally valid current-generation outputs at file mtime without waiting for child return, retries a 45-minute Silent-child stall within the three-attempt budget, fills newly free slots up to `QA_BROWSER_LANES`, and overlaps only independent Stage 5 objects/files on authenticated `oN` sessions."
  - State: **not closed** — the user confirmed E1, but ship pre-landing review found a load-bearing v3 distinct-account defect. No PR was created, pushed, or merged.
  - Next action: open a new bounded correction task that persists and reserves each active `wN` lane's authenticated account through dispatch, inventory selection, and sparse authentication; test both staggered lane directions before resuming closure.
- Remaining after Stage 2: Stage 3 — Trim the Executor preamble and make screenshot hopping real; Stage 4 — Proven absence, capture hardening, and force-promoted knowledge.
- Integration branch: `wayfinder/qbt-improvement-clusters` at `ba92653d2` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`).

## Branch + PR

- Stage branch: `wayfinder/qbt-improvement-clusters-s2`
- Current code HEAD before this handoff refresh: `1d7f996a0eac6a7a6c5e936a1a20eb1b4ffd20f7`
- Stage 2 commits:
  - `b23a5b010` — output-driven dispatch pools
  - `768ca206b` — Stage 5/v3 silent-child lifecycle recovery
  - `717d4279d` — staggered pool identities
  - `7f6184864` — auth/manifest and simultaneous-resume integration fixes
  - `b89585f41` — v3 staggered-session fencing and canonical retry mtime fence
  - `1d7f996a0` — inverse sparse-lane authentication checks
- Stage 2 PR: none
- Final integration-to-base PR: none

## Environment & ports

- No app services or ports are required.
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`
- Node: `v25.8.1`
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.

## Done (with evidence)

- [x] Stage 1 remains closed in PR [#769](https://github.com/xuyin_mstr/qa-skills/pull/769), merged into the integration branch.
- [x] Stage 2 output-driven admission, authoritative completion timing, 45-minute/three-attempt recovery, event-derived slot fill, Stage 5 object/file overlap, verified session closure, and simultaneous Stage 5/v3 resume were implemented with RED/GREEN evidence in `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-report.md`.
- [x] Canonical Stage 5 retry fencing is independently reviewed as addressed: an old canonical result cannot satisfy a newer dispatch, while a post-dispatch update can commit.
- [x] E1 was refreshed and confirmed by the user. Evidence:
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/test.log`
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/pool-decision.json`
  - `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/run/events.jsonl`
- [x] Controller Stage 2 gates on `7f6184864`: A1 149/149, A2 61/61, A3 78/78, A4 documentation 41/41, QBT ratchet clean, and `npm test` green with 22,468 Vitest tests, 12 isolation suites, 164 Bats tests, and 13 cleanup checks.
- [x] Fix round 4 on `b89585f41`: affected matrix 63/63, A1 150/150, A2 61/61, A3 78/78, A4 41/41, ratchet/diff clean, and full `npm test` green with 22,471 Vitest tests plus all remaining gates.
- [x] Fix round 5 on `1d7f996a0`: affected matrix 67/67, A1 150/150, A2 61/61, A3 78/78, A4 41/41, ratchet/diff clean. Its only `npm test` attempt was externally terminated with exit 143 during Vitest; it is not green evidence and was not retried.

## Remaining (ordered)

- [ ] Start a new bounded Stage 2 correction task; do not label it fix round 6 because the five-round SDD breaker tripped.
- [ ] Add a failing integration test for account reservation across staggered v3 slot fill: an active `w2/u2` plus a free `w1` must not recompute the replacement as `w1/u2`; either reserve a different compatible account or reject before manifest emission.
- [ ] Persist the active lane's authenticated account identity in durable dispatch/auth evidence and consume that identity in inventory selection and sparse authentication. Preserve both lane directions, true no-active serial base compatibility, exact `wN` prompt/env/manifest/ledger identity, and fail-closed behavior.
- [ ] Run a fresh scoped review of the new correction, then run the exact Stage 2 A1–A4 gates and a controller-owned `npm test` on the final tree.
- [ ] Resume `stage-done`: create the Stage 2 PR targeting `wayfinder/qbt-improvement-clusters`, merge only after clean review/gates, refresh this handoff, and then hand off Stage 3.
- [ ] Complete Stage 3 and Stage 4, then run final whole-branch review and open the integration-to-base PR without merging it.

## Deviations

- Stage 2 required five review/fix rounds plus two ship pre-landing fixes because pure pool tests initially missed integration behavior at auth/manifest, simultaneous-resume, inverse sparse-lane, and active-account boundaries.
- The SDD five-round breaker tripped with one real load-bearing P0 still open. The branch was deliberately left unpushed and unmerged rather than treating focused GREEN as sufficient.
- The original deferred Minor remains: `skills/qa-browser-test/scripts/run.sh` help still describes the removed whole-wave `BATCH_IN_FLIGHT` refusal and force override. It is not part of the load-bearing correction.

## Awaiting human confirmation

- Stage 2 closure is blocked pending durable active-account reservation for staggered v3 slot fill and a clean final review/full-suite run.

## Gotchas & landmines

- Residual P0 reproduction: initial assignment has finished `w1/u1` and active `w2/u2`; replacement planning recomputes replacement `w1/u2` and active `w2/u3`, authenticates only `w1`, and leaves both live sessions on `u2`. Session identity alone is insufficient; account identity must be durable and reserved.
- Do not dispatch another numbered fix round under the completed five-round loop. Treat the correction as a new bounded task with its own TDD and review package.
- Preserve the existing single event/dispatch source of truth; do not introduce a second mutable pool ledger.
- Five non-blocking pre-landing P1 notes remain for later triage: generation-safe lifecycle reduction, `unit_kind` in stage-ledger identity, fail-closed malformed JSONL handling, timeouts around session close/list subprocesses, and cleanup after partial multi-session authentication failure.
- The full repository suite takes roughly 14–18 minutes and emits expected negative-path diagnostics. Shared-host cleanup killed the fix-round-5 run; check for competing Vitest cleanup processes before the next final run.
- Keep using this dedicated worktree. Do not implement in the tracker worktree or primary checkout, and do not remove worktrees during stage transitions.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters && git status -sb
```
