# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 4 is closed and fast-forwarded. Start Stage 5 from exact capsule candidate `0450e975`. Do not start from integration tip `26c11025`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery** (PR #714, fast-forwarded into `codex/customer-defect-triage` as `26c11025`; capsule candidate remains `0450e975d1e8538a48e4e637506833a96df83cf3`, tree `9a162953eefb8621bb0aba7cbd10e567bb387db9`, seal `c163f0219d1bb84cff5a241a7ce5eed0b8412e98c8a6390084b4634199368b15`)
- Next: **Stage 5 — Sealed-entry closed-defect knowledge synchronization**
  - Milestone: "From a one-time exact-Stage-4 preflight and protected first-commit seal, every closure synchronizes idempotently into operational/raw knowledge, only evidence-ready lessons become drafts, reopen/reclosure preserves history, and later Stage 5 commits validate the same immutable upstream closure without an exact-current-HEAD deadlock."
- Remaining after that: Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 5 branch to create: `codex/customer-defect-triage-s5` from `0450e975d1e8538a48e4e637506833a96df83cf3` only.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `26c11025`.
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/714 — MERGED by fast-forward (not squash).
- Stage 5: none yet.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Stage 4 capsule: `gates/stage-4/gate-capsule/` mode `0500`/`0400`. Stage 4 parent dir is `0700`.
- Jira: load `/Users/xuyin/Documents/Repository/qa-skills/.env`. Live research is `--live --read-only`.
- Stage 1 as-of for the bound ledger is inventory cutoff `2026-08-10T01:33:05.412Z`.

## Done (with evidence)

- [x] Stage 4 A1 this turn: 25/25 + verify green (12 candidates, roster approved, 0 hash/pre-approval/unreviewed).
- [x] Stage 4 A2 this turn: 13/13 + ranking green (all mismatch counts 0).
- [x] Stage 4 A3–A5 this turn: green (0.90/0.85, no cross-cohort pool, metric/budget/attempt mismatches 0).
- [x] P1 this turn: 28/28 predecessor/seal/gate-command.
- [x] `require-gate --stage 4` this turn: exit 0, candidate `0450e975`, seal `c163f021…`.
- [x] E1/E2 confirmed by user at stage-done. Artifacts: `docs/handoffs/evidence/s4/`.
- [x] PR #714 fast-forwarded. Integration tip `26c11025`. Capsule commit `0450e975` is a first-parent ancestor.

## Remaining (ordered)

- [ ] Stage 5: branch `codex/customer-defect-triage-s5` from `0450e975` (no intermediate commit).
- [ ] Stage 5 entry: run Stage 4 A1–A5/E1–E2 exact-HEAD validation once, then `record-predecessor`, then Task 5.1 as the first Stage 5 commit with the two required trailers, then `seal-entry`.
- [ ] P2 plan-hash amendment still open: file is `2fed42417af00c01f2a060d14d33f3b5b3b82695aa906d0be001589974314ed7`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract file.
- [ ] Stages 6–7 after Stage 5 closes.

## Deviations

- Parallel lanes A/B/C, then serial 4.6.
- `validGroundProfile` aligned to persist/cohesion shapes by user approval. Not a v9 amendment.
- Recapture restamped existing corpus/ledger; did not re-hit live Jira after the first live research.
- Stage-done merged with `--ff-only`, not squash, so the Stage 5 parent OID stays `0450e975`.
- A3 sealed run has no scored ranking rows; gates were recorded at 0.90/0.85 with empty cohorts.

## Awaiting human confirmation

- P2 plan-hash amendment vs relocated Stage 5 contract bytes. User closed Stage 4 with this gap visible.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Stage 5 must start from `0450e975`, not `26c11025` or any later handoff commit.
- `chmod 0500` on `gates/stage-4` itself makes later writes `TRANSITION_WRITE_UNSAFE`. Leave the parent `0700`; lock only the capsule.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout -B codex/customer-defect-triage-s5 0450e975d1e8538a48e4e637506833a96df83cf3
git log -1 --oneline
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 4
```
