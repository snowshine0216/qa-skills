# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Just closed: **Stage 1 — Ship the Lifetime allowlist and writer firewall** (PR #769, squashed into `wayfinder/qbt-improvement-clusters` as `583de9ba1`)
- Next: **Stage 2 — Commit on output, recover silent children, slot-fill, and overlap Stage 5**
  - Milestone: "Stage 5/6 commits structurally valid current-generation outputs at file mtime without waiting for child return, retries a 45-minute Silent-child stall within the three-attempt budget, fills newly free slots up to `QA_BROWSER_LANES`, and overlaps only independent Stage 5 objects/files on authenticated `oN` sessions."
- Remaining after that: Stage 3 — Trim the Executor preamble and make screenshot hopping real; Stage 4 — Proven absence, capture hardening, and force-promoted knowledge
- Integration branch: `wayfinder/qbt-improvement-clusters` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`)

## Branch + PR

- Integration branch: `wayfinder/qbt-improvement-clusters` at `583de9ba1`
- Closed stage PR: [#769](https://github.com/xuyin_mstr/qa-skills/pull/769) — merged
- Final integration-to-base PR: none yet

## Environment & ports

- No app services or ports are required.
- Repository root for this workstream: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`.
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.
- Node used for the Stage 1 closure: `v25.8.1`.

## Done (with evidence)

- [x] Stage 1 exact Lifetime allowlist gate — 2/2 tests passed.
- [x] Stage 1 survivor/count/raw-result contract — 28/28 tests passed.
- [x] Stage 1 writer firewall — 65/65 tests passed.
- [x] QBT ratchet — `npm run ratchet:qbt` exited 0 with no regressions.
- [x] Repository regression — Vitest 1,944 files passed and 1 skipped; 22,401 tests passed and 12 skipped; isolation passed; Bats 164 tests with 0 failures; cleanup-strays 13/13; `npm test` exited 0.
- [x] E1 writer-firewall evidence confirmed by the user — `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters-s1/.superpowers/sdd/2026-08-24-qbt-improvement-clusters/stage-1-review-package/E1-final-report-writer-firewall.md`.
- [x] PR #769 squash-merged into the integration branch as `583de9ba1`; remote Stage 1 branch deleted; integration worktree retained.

## Remaining (ordered)

- [ ] Stage 2 — implement output-driven commit, 45-minute stall recovery, slot-fill, and safe Stage 5 object/file overlap on `wayfinder/qbt-improvement-clusters-s2` using TDD and implementer review.
- [ ] Stage 3 — trim the Executor preamble and implement canonical screenshot hopping.
- [ ] Stage 4 — add the proven-absence registry, capture hardening, and force-promoted knowledge flow.
- [ ] Run final whole-branch review, open the integration-to-base PR, and leave it unmerged for the user.

## Deviations

- The first Stage 1 closure exposed repository-wide baseline failures. The user approved a bounded baseline-repair expansion; four separately reviewed repair tasks were included in PR #769 before the Stage 1 feature change. Their combined repair evidence is recorded in `.superpowers/sdd/2026-08-24-qbt-baseline-repair/progress.md` in the integration worktree.
- `gh pr merge --squash --delete-branch` merged successfully but returned exit 1 when it tried to switch locally to the integration branch, which was already checked out in its dedicated worktree. The integration worktree was updated with `git pull --ff-only`, and the remote Stage 1 branch was then deleted explicitly.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Keep using the dedicated integration worktree; do not implement in the tracker worktree or the primary checkout.
- The full repository suite takes roughly 14 minutes and emits expected negative-path diagnostics before its final green summary; use the final exit and four-gate summary as authority.
- The Stage 1 worktree remains at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters-s1` with its local branch checked out, although the remote branch is deleted. Do not remove worktrees during stage transitions.
- Stage 2 is lifecycle-sensitive: preserve current-generation fencing, one terminal owner, the output-only 45-minute clock, `oN` object sessions, and matrix/dependency serialization exactly as specified in the plan and resolved ticket.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters && git status -sb
```
