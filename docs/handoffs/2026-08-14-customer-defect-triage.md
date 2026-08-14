# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 5 is closed and fast-forwarded. Start Stage 6 from integration tip after this handoff. Entry gate is `require-gate --stage 5`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 5 — Sealed-entry closed-defect knowledge synchronization** (PR #716, fast-forwarded into `codex/customer-defect-triage` as `1f282058`; Stage 5 candidate remains `cdf132b7eb84bf9d5703c305146adba182d607c7`, tree `ee435e1b2a877591470f07338435e1750fe99fee`, capsule seal `288ac4d19a7baa7ceb20d6e16ddca188117672a98e35666df7433872d14dcac7`; entry seal `9d4da16ba27c22b258470fbad585b6cb2b1fe766cea1910cbbe0020748f73c9c`, anchor `aa74667c9428533e0169375a7be38f5a9489900c`)
- Next: **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery**
  - Milestone: "The real service on `0.0.0.0:4319` serves three projection-only views, exposes per-issue and aggregate body-free `processedBy[]` truth including non-triage source issues, shows pending `assignmentCommand.selectedAccountId` and reread-confirmed `currentAssignee` separately, uses a separately approved recorded-operator directory, executes fenced Jira assignment/comment/recovery commands, renders responsive accessible table/card states, and reconciles hourly Teams plus daily Teams/Feishu delivery receipts."
- Remaining after that: Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 6 branch to create: `codex/customer-defect-triage-s6` from integration HEAD after this handoff.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `1f282058` before this handoff commit.
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/716 — MERGED by fast-forward (not squash). First-parent chain is `1f282058` → `cdf132b7` → … → `aa74667c` → `0450e975`.
- Stage 6: none yet.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running (Stage 6 starts it).
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Stage 5 capsule: `gates/stage-5/gate-capsule/` mode `0500`/`0400`. Do not restamp sealed A1–A4/E1–E2 files.
- Jira: load `/Users/xuyin/Documents/Repository/qa-skills/.env`. Live mutation is Stage 6.

## Done (with evidence)

- [x] A1 this turn: 15/15, exit 0 (`/tmp/stage-done-s5/A1/vitest.json`).
- [x] A2 this turn: 22/22, exit 0 (`/tmp/stage-done-s5/A2/vitest.json`).
- [x] A3 this turn: 27/27, exit 0 (`/tmp/stage-done-s5/A3/vitest.json`).
- [x] A4 this turn: replay exit 0; operational 3 / raw 3 / draft 2; mismatches 0. Sealed report copied to `docs/handoffs/evidence/s5/`.
- [x] P4 `require-entry` this turn: exit 0 after integration merge (`anchorCommit` `aa74667c`).
- [x] `require-gate --stage 5` this turn: exit 0, candidate `cdf132b7`, seal `288ac4d1…`.
- [x] E1/E2 confirmed by user at stage-done. Artifacts: `docs/handoffs/evidence/s5/`.
- [x] PR #716 fast-forwarded. Integration tip `1f282058`.

## Remaining (ordered)

- [ ] Stage 6: branch `codex/customer-defect-triage-s6` from integration HEAD; `require-gate --stage 5`.
- [ ] P5/P2 plan-hash amendment still open: file is `2fed42417af00c01f2a060d14d33f3b5b3b82695aa906d0be001589974314ed7`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract file.
- [ ] Stage 7 after Stage 6 closes.

## Deviations

- Stage 5 started from exact capsule `0450e975`, not integration tip `409672c7`.
- Official `record-predecessor` at `0450e975` needed authorized wiring (promotion remap, skip evidence-artifact bodies, omit Stage 5 relocated extras, two-root registry, protected-blob lookup). Those live in the first sealed commit `aa74667c` plus descendant `3df09ec6`.
- Integration had three post-Stage-4 docs commits. Merged them into `s5` as second parent so first-parent stays the Stage 5 chain; then fast-forwarded integration. Not a squash.
- A1–A4 at stage-done were re-run to `/tmp/stage-done-s5/` so sealed `0400` gate files were not overwritten.

## Awaiting human confirmation

- P5 plan-hash amendment vs relocated Stage 5 contract bytes. User closed Stage 5 with this gap visible (same as Stage 4).
- Parked A4 residual: `replayMismatchCount` is not an independent fixture-count lock. Official A4 bytes already record 3/3/2.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only. A squash or an integration-first merge would drop `aa74667c` from the first-parent walk and break Stage 5 entry.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Stage 6 entry is `require-gate --stage 5`, not an exact-current-HEAD Stage 5 candidate check. Integration may have this handoff commit on top of `1f282058`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Leave Stage 5 capsule parent writable (`0700`) and lock only the capsule (`0500`).

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout -B codex/customer-defect-triage-s6
git log -1 --oneline
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 5
```
