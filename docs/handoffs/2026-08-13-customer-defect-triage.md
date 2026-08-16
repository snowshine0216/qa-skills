# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 3 capsule is written and `require-gate --stage 3` is green. Do **not** run `stage-done` until the user confirms the recaptured E1.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed (pending user E1 confirm + `stage-done`): **Stage 3 — Lifecycle, projections, recent rows, and outbox state**
  - Milestone: "Jira plus committed journals replay to stable lifecycle generations, exact meaningful-progress clocks, four active summaries, reconciliation/recent rows, material deltas, independent channel outboxes, and atomically published projections with identical high-water marks after restart."
  - Stage 3 candidate: `94fb207ace3b1bbe1f9b04cfe1fe2c0303aae2b6` (tree `1f5a9ae1b8a075ce4b7946914c11dcf1107d1c1b`).
  - Capsule: written and required. Seal SHA-256 `5e357b823ffee8d0f9d2386f9e7f431c349a0a3927d8225688e447013fbabfdb`.
- Next after `stage-done`: **Stage 4 — Owner research and calibrated proposals**
  - Milestone: "A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts."
- Remaining after that: Stage 5 closed-knowledge sync; Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 3 branch in that worktree: `codex/customer-defect-triage-s3`. Fast-forward only into integration. PR: none yet.

Active Stage 2 live amendment is **v8**, chained to immutable v7. V1–v7 packages are immutable. The Stage 2 capsule and real E2 stay on v7 evidence at candidate `98dcf77f`.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `032f8eb7` (docs-only handoff after Stage 2). That commit fails `require-gate --stage 2` because A2 evidence is bound to `98dcf77f`.
- Stage 3: `codex/customer-defect-triage-s3`. PR: none yet. Do not merge until the user confirms E1 and `stage-done` fast-forwards.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Never write customer-defect output under `/Users/xuyin/.qa-skills` or this worktree’s `output/`.
- Bound Stage 3 evidence and capsule are mode `0400` / directory `0500` under `gates/stage-3/`.
- SDD ledger: `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md`

## User decisions (2026-08-13) — binding

Already executed this session. Keep them as settled history.

### 1. Stage 2 successor trust change — sealed as v8

Successor commit `958451cc75a114fd10a4d18bec02a9e073cec465` (tree `33aa866451d7fcdb77e2ad0815e14a8148171409`). Package `gates/stage-2/trust-amendments/v8/` is locked `0500`/`0400`, approved by `xuyin`.

1. A2 / historical amendment load against sealed Stage 2 candidate `98dcf77f` (capsule `candidateCommit` / v7 successor). `loadAmendmentAuthority(98dcf77f)` returns v7 so E2/capsule still match. v8 applies only at the v8 successor or a first-parent descendant.
2. `STAGE2_POST_MIGRATION_FILES` admits the six Stage 3 evidence paths plus Stage 3 `gate-result.json` and `gate-capsule/*`.
3. Successor protected map records `command-registry.mjs` blob `4f2054913724d41775435ab406cdb13a4a37566e` (v7 had `ec8ca0184fa80b1cb6022db524328d2bd2accec4`).

Stage 2 contract / `attempts/v7` E2 were not recaptured. `require-gate --stage 2` is green at the v8 successor and later first-parent descendants.

### 2. E1 recapture bar — recaptured at `94fb207a`

1. High-water marks are A5 stream `lineCount`s: lifecycle 21, progress 10, delivery 9 (not fixture 22 / 8 / 8).
2. Every visible row has an explicit label; non-active rows are `Not active triage`. No bare `null`.
3. Every delta prints `material=true` or `material=false`.
4. Identity map is fixture IDs only (`qe-1`, `assignee-*` → themselves). `processedBy[]` stays account IDs. No invented roster.

E1 remains fixture-backed (`multi-generation-timeline.json`).

## Done (with evidence)

- [x] Stage 2 closed at `98dcf77f`.
- [x] Stage 3 lanes A/B/C implemented, reviewed, fixed, merged.
- [x] User approved the v8-class successor and the E1 recapture bar.
- [x] v8 successor implemented (TDD). Independent Spec + Standards reviews of `958451cc`: no blockers. `capture/verify/review-amendment-v8 --approved-by xuyin` sealed. Focused amendment suite: 11 files / 68 tests green.
- [x] `require-gate --stage 2` green at v8 successor (candidate still `98dcf77f`).
- [x] E1 bar implemented at `94fb207a`. Recaptured A1–A5/E1. A5: `replayMismatchCount` / `sharedWriterViolationCount` / `staleFencePublishCount` = 0, `generationCount` 6, HWM 21/10/9.
- [x] `write-gate --stage 3 --approved-by xuyin` and `require-gate --stage 3` green. Capsule candidate `94fb207a`.

## Remaining (ordered)

- [ ] User confirms recaptured E1 (`gates/stage-3/eyeball/E1/lifecycle-review.md`): HWM match A5, no bare null categories, material flags, identity map.
- [ ] Then `stage-done` with fast-forward only into `codex/customer-defect-triage`.
- [ ] Stage 4 next: real five-project owner research and approved roster. That is when real QE display names become authoritative for `processedBy`.

## Deviations

- Stage 3 started from `98dcf77f`, not integration `032f8eb7`, because the latter fails `require-gate --stage 2`.
- A1–A3 tests live in literal shim files so Vitest suite basenames match `STAGE_TRUST_TEST_FILES`.
- `command-registry.mjs` was edited (protected). `cli.mjs` and `run.sh` were not.
- v8 keeps `STAGE_2_CONTRACT` / `attempts/v7` as the Stage 2 capsule contract. No `attempts/v8` Stage 2 recapture.
- Live `loadAmendmentAuthority(HEAD)` is v8; `loadAmendmentAuthority(98dcf77f)` falls back to v7 so sealed E2/capsule still bind.
- Stage 3 capsule/gate-result paths were added to the relocated-tree allowlist so `require-gate --stage 3` would not fail after `write-gate`.
- Full `npm test` was not run at `94fb207a`.

## Awaiting human confirmation

- Recaptured E1 eyeball (HWM 21/10/9, no bare null, material flags, fixture-only identity map). Capsule is already written; confirm before `stage-done`.
- `stage-done` / fast-forward into `codex/customer-defect-triage`. Not confirmed.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v7 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- `processedBy[]` is the only stored processing fact. Assignment is separate. `BCDA-10700` stays `not_triage_eligible`.
- Recapture after every candidate-changing commit. Evidence binds `candidateCommit` / `candidateTree`. A handoff-only commit after `94fb207a` does not require recapture; `require-gate --stage 3` accepts first-parent descendants of the capsule candidate.
- `require-gate --stage 2` / `--stage 3` currently takes ~6 minutes (protected-map + E2 verifier).
- Do not invent Stage 4 roster names on Stage 3 E1.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s3
# After the user confirms E1:
#   inspect gates/stage-3/eyeball/E1/lifecycle-review.md
#   then run the stage-done skill (fast-forward only into codex/customer-defect-triage)
```
