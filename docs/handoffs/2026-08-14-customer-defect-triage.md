# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 3 is closed on the integration branch. Branch off `codex/customer-defect-triage-s4` before Stage 4 work.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 3 — Lifecycle, projections, recent rows, and outbox state** ([PR #710](https://github.com/xuyin_mstr/qa-skills/pull/710), fast-forwarded into `codex/customer-defect-triage` as `d3462a3d1d145d4fc50fbc434f0328539d302afa`). Capsule candidate `94fb207ace3b1bbe1f9b04cfe1fe2c0303aae2b6` (tree `1f5a9ae1b8a075ce4b7946914c11dcf1107d1c1b`), seal `5e357b823ffee8d0f9d2386f9e7f431c349a0a3927d8225688e447013fbabfdb`.
- Next: **Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery**
  - Milestone: "A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts."
- Remaining after that: Stage 5 closed-knowledge sync; Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Next stage branch: `codex/customer-defect-triage-s4` (create from current integration HEAD).

Active Stage 2 live amendment is **v8**, chained to immutable v7. The Stage 2 capsule and real E2 stay on v7 evidence at candidate `98dcf77f`.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `d3462a3d` (fast-forward of Stage 3).
- Stage 3 PR: [#710](https://github.com/xuyin_mstr/qa-skills/pull/710) merged by fast-forward (not squash).
- Stage 4: no branch yet.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Never write customer-defect output under `/Users/xuyin/.qa-skills` or this worktree’s `output/`.
- Bound Stage 3 evidence and capsule are mode `0400` / directory `0500` under `gates/stage-3/`.
- SDD ledger: `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md`

## Done (with evidence)

- [x] Stage 2 closed at `98dcf77f`.
- [x] v8 successor sealed at `958451cc`. `require-gate --stage 2` green on descendants.
- [x] Stage 3 A1–A4 rechecked this close: 6 files / 38 tests green.
- [x] Stage 3 A5 rechecked: status green, replay/shared/stale = 0, HWM lifecycle 21 / progress 10 / delivery 9.
- [x] `require-gate --stage 3` green after the integration merge (candidate `94fb207a`).
- [x] E1 confirmed (user “go ahead” after the fixture / AI-proposed explanation). Artifact: `gates/stage-3/eyeball/E1/lifecycle-review.md`.
- [x] Fast-forward `codex/customer-defect-triage` to `d3462a3d`. PR #710. Worktree kept.

## Remaining (ordered)

- [ ] Create `codex/customer-defect-triage-s4` from integration `d3462a3d`.
- [ ] `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 3` as the Stage 4 entry gate.
- [ ] Stage 4: real five-project owner research, 12-person roster approval, `processedBy[]` derivation, calibrated proposals, Stage 5 predecessor/seal machinery. Real QE display names become authoritative only after the roster is approved.

## Deviations

- Stage 3 started from `98dcf77f`, not integration `032f8eb7`. Landing required a merge of the Stage 2 docs-only handoff (`032f8eb7`) into Stage 3 so integration could fast-forward. First parent stayed on the Stage 3 line.
- Merge used **fast-forward**, not squash, so the Stage 3 capsule first-parent ancestor `94fb207a` remains reachable.
- v8 keeps `STAGE_2_CONTRACT` / `attempts/v7` as the Stage 2 capsule contract.
- Full `npm test` was not the Stage 3 gate; pre-push ran 135 files / 2478 tests green on both s3 and integration pushes.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v7 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- `processedBy[]` is the only stored processing fact. Assignment is separate. `proposedQePOC` is Stage 4. `BCDA-10700` stays `not_triage_eligible`.
- Recapture after every candidate-changing commit. Evidence binds `candidateCommit` / `candidateTree`.
- `require-gate --stage 2` / `--stage 3` currently takes ~6 minutes.
- Stage 3 E1 is fixture-backed (`multi-generation-timeline.json`), not live Jira. “Unscheduled · AI proposed” is a summary bucket from `disposition: accepted`, not a displayed owner.
- Lane worktrees `qa-skills-s3-a/b/c` still exist; they are leftover Stage 3 lanes, not the integration worktree.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage
git pull --ff-only
git checkout -b codex/customer-defect-triage-s4
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 3
```
