# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. The user approved the Stage 2 successor trust change **and** required an E1 quality recapture **before** `write-gate --stage 3`. Do not write the Stage 3 capsule until both are done.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 2** ([PR #707](https://github.com/xuyin_mstr/qa-skills/pull/707), sealed candidate `98dcf77fab45c9999c76b8c6a8450e6f13b9ef55`).
- In progress: **Stage 3 — Lifecycle, projections, recent rows, and outbox state**
  - Milestone: "Jira plus committed journals replay to stable lifecycle generations, exact meaningful-progress clocks, four active summaries, reconciliation/recent rows, material deltas, independent channel outboxes, and atomically published projections with identical high-water marks after restart."
  - Domain implementation candidate (pre-trust-amendment): `f53db7d6f08958558de3ede9dff75e9f8c663ad2` (tree `7e39888b5eee96a132707966aaacdbf1ae222225`).
  - Capsule: **not written**. Do not call `write-gate --stage 3` until the approved successor is sealed **and** E1 has been recaptured to the bar below.
- Remaining after Stage 3 close: Stage 4 owner research; Stage 5 closed-knowledge sync; Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 3 branch in that worktree: `codex/customer-defect-triage-s3` at `6ce13559` (handoff-after-block; parent of this refresh).

Active authority is v7. V1–v6 packages are immutable superseded evidence.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `032f8eb7` (docs-only handoff after Stage 2). That commit fails `require-gate --stage 2` because A2 evidence is bound to `98dcf77f`.
- Stage 3: `codex/customer-defect-triage-s3`. PR: none yet. Do not merge until `require-gate --stage 3` is green.
- Lane worktrees already merged: `qa-skills-s3-a`, `qa-skills-s3-b`, `qa-skills-s3-c`.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Never write customer-defect output under `/Users/xuyin/.qa-skills` or this worktree’s `output/`.
- Stale pre-recapture E1/A5 live at `gates/stage-3/` (mode `0400`). Recapture must overwrite them at the **new** candidate after the successor lands. `readBound` requires mode `0400`.
- SDD ledger: `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md`
- Last green Stage 2 entry: `require-gate --stage 2` at exact `98dcf77f`.

## User decisions (2026-08-13) — binding

The user approved **both** of the following in one decision. A resume session must treat them as already settled.

### 1. Stage 2 successor trust change — approved

Implement a Stage 2 successor (v8 or equivalent) that does **all three**:

1. Load amendment/A2 authority against the sealed Stage 2 candidate `98dcf77f` (or the capsule `candidateCommit`) when validating a first-parent descendant — not against current `HEAD`.
2. Admit the exact Stage 3 evidence paths under `gates/stage-3/` into the relocated-tree allowlist, **or** confine that walk to `gates/stage-2`. Today `STAGE2_POST_MIGRATION_FILES` is only `gates/stage-2/**`, so captured `gates/stage-3/**` files make `RELOCATED_ARTIFACT_TREE_INVALID`.
3. Record the new `command-registry.mjs` blob in the successor protected map (minimum dispatch of `replay-lifecycle` / `render-lifecycle-review` via `scripts/lib/stage3/runtime.mjs`).

Use the same TDD / exact-OID review discipline as Stage 2 Task 2.6. Do not invent a larger amendment. Do not edit Stage 3 domain reducers in the trust wave unless a recapture bug requires it.

### 2. E1 recapture bar — required before `write-gate --stage 3`

After the successor is sealed, recapture A1–A5 and E1 at that new `HEAD`. `write-gate --stage 3` is forbidden until E1 satisfies all of:

1. **High-water marks match A5.** Print the replay’s actual stream `lineCount`s from A5, not the fixture’s declared `segmentHighWaterMarks`. The stale file printed lifecycle 22 / progress 8 / delivery 8; A5 measured 21 / 10 / 9.
2. **Minimum null category.** Every visible row has an explicit label: one of the four active summaries, an overlay (`Assignment reconciliation`, `Recently human assigned`, `Recently human reassigned`), or a named non-active label such as `Not active triage`. Bare `null` is not acceptable.
3. **Every delta has `material=true` or `material=false`.** No `material=undefined`.
4. **Display-name map on the literal E1 surface.**
   - Stored `processedBy[]` and assignee identity remain Jira **account IDs**. Do not put display names inside `processedBy[]`.
   - Row text may show the Jira display name.
   - E1 must include a map table of every identity that appears: account ID → display name (processors and assignees).
   - Empty `processedBy=[]` stays empty when the fixture has no processor.
   - **Do not** replace fixture ids such as `qe-1` with real roster people (`yaolli`, `xuyin`, …). There is no approved eligible roster until Stage 4. Inventing those names on Stage 3 E1 would fake owner research.
   - Names in the map come only from identities the fixture/source already carries — not a guessed roster.
   - The live page (“show only display names”) is Stage 6. E1 is the audit review: readable names **plus** the ID map.

E1 remains fixture-backed (`multi-generation-timeline.json`). That is the Stage 3 contract. It is not live Jira and must not be presented as live Jira.

## Done (with evidence)

- [x] Stage 2 closed at `98dcf77f`.
- [x] Stage 3 lanes A/B/C implemented, reviewed, fixed, merged. Post-merge focused suite: 11 files / 56 tests green.
- [x] Task 3.5 replay on `f53db7d6`: `run.sh replay-lifecycle` / `render-lifecycle-review` work. A1–A4 vitest JSON, A5 green (`replayMismatchCount` / `sharedWriterViolationCount` / `staleFencePublishCount` = 0, `generationCount` 6), E1 has sealed headings. Controller re-ran A1–A4 + replay: 7 files / 39 green.
- [x] User approved the v8-class successor and the E1 recapture bar (this handoff).

## Remaining (ordered)

- [ ] Implement and independently review the approved Stage 2 successor (the three bullets under User decision 1). Seal it the same way as prior v7 work. Do not `write-gate --stage 3` in this step.
- [ ] Recapture A1–A5/E1 at the post-successor candidate. Fix E1 to the recapture bar (HWM / category / material / display-name map). `chmod 0400` bound evidence.
- [ ] `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 3 --approved-by xuyin`
- [ ] `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 3`
- [ ] User confirms E1. Then `stage-done` with fast-forward only into `codex/customer-defect-triage`.
- [ ] Stage 4 next: real five-project owner research and approved roster. That is when real QE display names become authoritative for `processedBy`.

## Deviations

- Stage 3 started from `98dcf77f`, not integration `032f8eb7`, because the latter fails `require-gate --stage 2`.
- A1–A3 tests live in literal shim files so Vitest suite basenames match `STAGE_TRUST_TEST_FILES`.
- `command-registry.mjs` was edited (protected). `cli.mjs` and `run.sh` were not.
- Full `npm test` was not run at `f53db7d6`.
- Current E1/A5 at `gates/stage-3/` are bound to `f53db7d6` and fail the new E1 bar. They are stale after the successor lands.

## Awaiting human confirmation

- E1 eyeball after recapture (HWM match A5, no bare null categories, material flags, display-name map). Not confirmed.
- Stage 3 capsule write/require after that recapture. Not confirmed.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v6 bytes.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- `processedBy[]` is the only stored processing fact. Assignment is separate. `BCDA-10700` stays `not_triage_eligible`.
- Recapture after every candidate-changing commit. Evidence binds `candidateCommit` / `candidateTree`.
- `write-gate --stage 3` before the successor + E1 bar is a process violation, not a shortcut.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s3
git rev-parse HEAD
# Then implement the approved v8-class Stage 2 successor (user decision 1).
# Do not write-gate --stage 3 until successor is sealed and E1 is recaptured to the bar above.
```
