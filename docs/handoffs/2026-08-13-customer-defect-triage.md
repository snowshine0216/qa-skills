# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving the Stage 1→7 gates, human approvals, real outer-orchestrator evidence, and production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12. It is mandatory for the remaining work.

- Keep one root integrator on the current critical path and fill every other available agent slot with bounded, disjoint work.
- Stage promotion, trust seals, human approvals, real outer dispatch, and Stage 7 rollout ordering remain serial and fail closed.
- On resume: inspect `git status`, read this handoff, the acceleration plan, and the Stage 3 plan block. Stage 3 **code and A1–A5/E1 evidence** are on `codex/customer-defect-triage-s3` at `f53db7d6`. The Stage 3 capsule is **not** written.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 2** ([PR #707](https://github.com/xuyin_mstr/qa-skills/pull/707), `98dcf77f`).
- In progress: **Stage 3 — Lifecycle, projections, recent rows, and outbox state**
  - Milestone: "Jira plus committed journals replay to stable lifecycle generations, exact meaningful-progress clocks, four active summaries, reconciliation/recent rows, material deltas, independent channel outboxes, and atomically published projections with identical high-water marks after restart."
  - Implementation candidate: `f53db7d6f08958558de3ede9dff75e9f8c663ad2` (tree `7e39888b5eee96a132707966aaacdbf1ae222225`).
  - Gate: **not written**. `write-gate --stage 3` and `require-gate --stage 3` exit 3.
- Remaining after that: Stage 4 owner research; Stage 5 closed-defect knowledge sync; Stage 6 service/dashboard/actions/delivery; Stage 7 scheduling and rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)

Active authority is v7. V1–v6 packages and `attempts/v1`–`v6` are immutable superseded evidence. Do not mutate those bytes.

## Branch + PR

- Integration: `codex/customer-defect-triage` at `032f8eb7` (docs handoff after Stage 2). That commit fails `require-gate --stage 2` because A2 evidence is bound to `98dcf77f`.
- Stage 3 branch: `codex/customer-defect-triage-s3` at `f53db7d6`, started from sealed Stage 2 candidate `98dcf77f`.
- Stage 3 PR: none yet. Do not merge until the Stage 3 capsule is green.

Lane worktrees (kept, already merged):

- `qa-skills-s3-a` / `codex/customer-defect-triage-s3-a`
- `qa-skills-s3-b` / `codex/customer-defect-triage-s3-b`
- `qa-skills-s3-c` / `codex/customer-defect-triage-s3-c`

## Environment & ports

- Node.js `v25.8.1`. Planned service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- `/Users/xuyin/.qa-skills/output/customer-defect-triage` must stay absent.
- Stage 3 evidence is already at `gates/stage-3/automated/A1–A5` and `gates/stage-3/eyeball/E1/` (mode `0400`).
- `require-gate --stage 2` at `98dcf77f` is the last known green Stage 2 entry.

## Done (with evidence)

- [x] Stage 2 closed at `98dcf77f`.
- [x] `codex/customer-defect-triage-s3` created from `98dcf77f`; `require-gate --stage 2` exit 0 at that commit.
- [x] Task 3.1–3.4 implemented on isolated lanes, reviewed, fixed, and merged. Focused integrator suite after merge: 11 files / 56 tests green.
- [x] Task 3.5 replay: `run.sh replay-lifecycle` / `render-lifecycle-review` work. Candidate `f53db7d6`. A1–A4 vitest JSON, A5 `result.json` (three zero counts, `generationCount` 6), E1 review with sealed headings, all mode `0400`.
- [x] Controller re-ran A1–A4 shims plus replay: 7 files / 39 tests green at `f53db7d6`.

## Remaining (ordered)

- [ ] **AUTONOMY-STOP — Stage 3 capsule.** `write-gate --stage 3 --approved-by xuyin` cannot succeed on any descendant of `98dcf77f` without an approved Stage 2 successor/authority change. Two independent fail-closed reasons:
  1. `loadStage2AmendmentAuthority` rebuilds A2 sanitized-observation evidence with `candidateCommit: currentHead`. V7 A2 bytes are bound to `98dcf77f`. Every later HEAD yields `REAL_E2_AMENDMENT_AUTHORITY_REQUIRED` once the relocated-tree check is not first.
  2. `productionPromotion` → `validateRelocatedArtifactTree` walks the entire production output tree. `STAGE2_POST_MIGRATION_FILES` is only `gates/stage-2/**`. The six captured `gates/stage-3/**` files make `RELOCATED_ARTIFACT_TREE_INVALID`.
  3. After those, `command-registry.mjs` (edited to dispatch Stage 3 verbs) is a v7 protected blob and would fail `exactCommitMap(currentHead, successor.protectedBlobs)`.
- [ ] After an approved trust change: recapture A1–A5/E1 at the new candidate, `write-gate --stage 3 --approved-by xuyin`, `require-gate --stage 3`, then `stage-done` with `--ff-only`.
- [ ] Carry `processedBy[]` / assignment / statistics into Stage 4 and Stage 6.
- [ ] Address or schedule Stage 1 P1s in `TODOS.md` before unattended Stage 7.

### Proposed trust change (needs explicit approval — do not invent)

A Stage 2 successor (v8 or equivalent) that does **all** of:

1. Load amendment/A2 authority against the sealed Stage 2 candidate `98dcf77f` (or the capsule `candidateCommit`) when validating a first-parent descendant, not against current HEAD.
2. Admit the exact Stage 3 evidence paths under `gates/stage-3/` into the relocated-tree allowlist (or confine that walk to `gates/stage-2`).
3. Record the new `command-registry.mjs` blob in the successor protected map (minimum dispatch of `replay-lifecycle` / `render-lifecycle-review` via `scripts/lib/stage3/runtime.mjs`).

Do not start this without user approval. It is the same class of work as the v2–v7 amendments.

## Deviations

- Stage 3 started from `98dcf77f`, not integration `032f8eb7`, because the latter fails `require-gate --stage 2`.
- A1–A3 tests live in the literal shim files so Vitest suite basenames match `STAGE_TRUST_TEST_FILES`. Domain test files re-import the shims.
- `command-registry.mjs` was edited (protected). `cli.mjs` and `run.sh` were not.
- Full `npm test` was not run at the Stage 3 candidate.

## Awaiting human confirmation

- Approve or reject the Stage 2 successor/authority change above. Without it, Stage 3 cannot write a capsule.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v6 bytes.
- Do not write customer-defect output under `/Users/xuyin/.qa-skills` or this worktree's `output/`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- `processedBy[]` is the only stored processing fact. `BCDA-10700` stays `not_triage_eligible`.
- A5 `segmentHighWaterMarks.path` values are tmpdir journals from the capture run; the profile only requires a non-empty array.
- Recapturing A1–A5/E1 after any new commit is required: those artifacts bind `candidateCommit`/`candidateTree`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s3
git rev-parse HEAD   # expect f53db7d6 unless a later trust-amendment commit exists
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2; echo EXIT:$?
```

If the user approved the trust change, start a v8 successor wave from `98dcf77f` using the same TDD/exact-OID review discipline as Stage 2 Task 2.6. Do not edit Stage 3 domain reducers in that wave.
