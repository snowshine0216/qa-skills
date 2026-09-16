# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T03:45:00Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1** is in progress.

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@97b21afb6f3fb1b75e0f4959956a39c105621bd9dfa721afff9a087943124362`
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s1-work-items.json@5e20a012bf1757141a5e45cdccb519a7b63e039495794ece7c398448334defae` (revision 2; `check-readiness.mjs` clean: 0 issues, 0 review items)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s1-readiness-review.md@17a82a68936ae2623b912c008bf3f2ea30cebbf6ec72ff5ea61adb2b6e1c8546` (17 cold-implementer + 15 cross-stage findings; 0 open-material after rev 2)
- Active or just closed: **Stage 1 — Human-reviewable test-object manifest gate** (active; S1.1, S1.2 done; S1.3–S1.5 remaining)
- Work-item IDs: `S1.1, S1.2, S1.3, S1.4, S1.5`
- Requirement IDs: `R1, R2, R3, R4, R5` (packet `requirements` block)
- Root session ID: Cursor conversation `0a0bf8a6-a5fd-4989-baf0-9e75761deb62`
- Session identity assurance: `operator-attested`
- Transition receipt path: `none` (stage not closed)
- Integration branch: `fix/qbt-object-manifest-continuation` (from `origin/main` `c1a8ef91d`)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills` (branch `fix/qbt-object-manifest-continuation-s1`, HEAD `fbfadce20`, deps installed)
- Next stage: `Stage 2 — Exclusive fixtures for mutating units` (only after Stage 1 is closed with `/stage-done`)
- Next milestone (verbatim, Stage 1): "A run stopped with `--objects-manifest-only` contains `test_objects_manifest.md` listing every fixture alias with its bound scenarios, access mode, inventory candidates, and a `decision`; a run without the flag cannot pass Stage 4.5 (even with `--skip-confirm`) while any row is `unresolved` or the decisions are stale, but an already-approved run is never re-gated; Stage 5 applies `test_objects_decisions.json` exactly once per decisions digest (`create_new` really clears every reuse marker) and stamps `inventory_reuse_manifest.json` rows it changed with `decision_source: 'operator'`; a run with no decisions file is byte-identical to today."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only, do not stack on or modify.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s1` (3 commits ahead of `fix/qbt-object-manifest-continuation`; not pushed)
- PR/ref: `none`

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s1-work-items.json` | `5e20a012…defae` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s1-work-items.json --root .` | `ready: true, 0 issues` | operator "approve others" 2026-09-16 (plan); packet rev 2 is planner-resolved |
| Fixture | `skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/{objects_aggregate,inventory_reuse_manifest,scenarios}.json` | `f606a71e…d402` / `686f8eb5…1a88` / `172a1d07…5d64` | sanitized from `output/qa-browser-test/BCIN-9446/runs/20260914T013659Z-44cca384` (see fixture README) | hosts/users redacted; `rg microstrategy` = 0 hits | commit `5e5cc4e26` |
| A1 (S1.1) | `skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifest.test.mjs`, `accessMode.test.mjs` | in commit `855bcfb57` | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifest.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/inventoryReuseDispatch.test.mjs` | `3 files / 17 tests passed` (implementer 6578d4ef); RED was `Cannot find module …testObjectManifest.mjs` | pending `/stage-done` |
| A2 (S1.2) | `skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifestMd.test.mjs` | in commit `fbfadce20` | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifestMd.test.mjs` | `1 file / 8 tests passed`; RED was `Cannot find module …testObjectManifestMd.mjs` | pending `/stage-done` |
| Dir regression | `skills/qa-browser-test/scripts/test/object-provisioning/**` | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning` | `36 files / 635 tests passed` (re-run by orchestrator 2026-09-16 11:38 +08) | — |
| A3–A6, E1, E2 | see plan Stage 1 tables | — | — | `open` (S1.3–S1.5 not implemented) | — |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `not-yet-merged` | `fix/qbt-object-manifest-continuation` | `none` | `none` | pending |

## Environment & ports

- Node ≥ 22.13 via nvm; `npm ci` already done in the kept worktree; vitest **4.1.10** (missing-module RED text is `Error: Cannot find module '<spec>' imported from <file>`).
- No browser, credentials or network needed for Stage 1; all proof is unit/integration tests over the sanitized fixture. Do not run live BCIN-9446 scenarios.
- Never write campaign state under the worktree's `output/`; the only production data root is `/Users/xuyin/Documents/Repository/qa-skills/output/`.

## Done (with evidence)

- [x] Plan approved and F7 descoped; open questions resolved with chosen defaults — plan §"Assumptions" (commit `5e5cc4e26`)
- [x] Stage 1 packet rev 2 written, checker clean, two independent readiness reviews dispositioned — receipts "Packet readiness", `s1-readiness-review.md`
- [x] Plan Stage 1 section reconciled with packet (S1.1–S1.5, A1–A6, E1–E2) — commit `5e5cc4e26`
- [x] Integration branch + s1 worktree created from `origin/main c1a8ef91d` — `git worktree list`
- [x] S1.1 `buildTestObjectManifest` / `deriveAccessMode` / `testObjectManifestDigest` / `KNOWN_DECISIONS` / `entryIdentity` export — A1, commit `855bcfb57`
- [x] S1.2 `renderTestObjectManifestMd` / `parseTestObjectDecisions` / `decisionsDifferFromDefaults` — A2, commit `fbfadce20`

## Remaining (ordered)

1. [ ] **S1.3** Stage 2.7 wiring + `--objects-manifest-only` (packet S1.3; 12-file runner command; SKILL.md must stay ≤ 620 lines by moving `## Cost Tracking` to `reference/cost-tracking.md`; bash test must **resume a prepared run dir** — see Gotchas). Commit `feat(qbt): S1.3 Stage 2.7 test_objects_manifest wiring + --objects-manifest-only`.
2. [ ] **S1.4** Stage 4.5 decisions gate (`lib/pipeline/testObjectDecisionsGate.mjs`: pure `evaluateDecisionsGate` + `runTestObjectDecisionsGate` called first in `runUserPlanApprovalStage`; never changes stage status; writes top-level `block_code`; `saveState` before throwing `SpawnSignal`; skipped when approval completed/skipped). Commit `feat(qbt): S1.4 test-object decisions gate at Stage 4.5`.
3. [ ] **S1.5** Stage 5 `applyTestObjectDecisions` once per decisions digest (`create_new` clears `reused_from_inventory`, `feasibility.creation_route`, `operator_confirmed_reuse`, rewrites `creation_steps`; `source` enum gains `operator`; `expectedUsageKeys` treats created `operator` entries as not dispatched; template enum updated). Commit `feat(qbt): S1.5 Stage 5 applies test-object decisions once`.
4. [ ] Run A6 `npx vitest run skills/qa-browser-test` and `npm test`; fix fallout.
5. [ ] Capture eyeball evidence E1/E2 into `docs/handoffs/evidence/qbt-object-manifest/s1/` (render the fixture manifest with a one-off script under /tmp; copy the spawn manifest from the A4 temp run) and record SHA-256s here.
6. [ ] Refresh this handoff, then `/stage-done` Stage 1 → PR from `-s1` into `fix/qbt-object-manifest-continuation` (never auto-merge; never target `main` directly).
7. [ ] Stage 2 packet (`s2-work-items.json`) + readiness reviews before any Stage 2 code.

## Deviations

- Implementer of S1.1/S1.2 added `testObjectManifestRows.mjs` (112 lines) to keep `testObjectManifest.mjs` under 200 lines; its helpers are re-exported from `testObjectManifest.mjs` so the packet export list holds.
- Fixture fact: `RPT_TemplatePrompt` also has 4 distinct mutating scenarios, so the manifest carries **two** `SHARED_MUTABLE_FIXTURE` warnings; A1 asserts exactly one for `RPT_NormalObjectPrompt` (filter on code+alias), not one overall.
- `parseTestObjectDecisions` additionally fails closed on duplicate table alias, non-32-hex `oid=` on any decision, and `schema_version !== 1`.
- `evidence_status: 'live'` = any `components[]` entry with `verified_at` or `evidence_ref`.

## Awaiting human confirmation

- none (operator approved the plan; packet rev 2 decisions are planner-level and recorded in `s1-readiness-review.md`).

## Transition repair

- none

## Gotchas & landmines

- **Untracked draft**: `skills/qa-browser-test/scripts/test/pipeline/testObjectManifestStage.test.mjs` (123 lines) was started by an S1.3 implementer that was aborted mid-run. It is uncommitted and unverified; read it, keep or rewrite, but do not assume it matches the packet.
- **CI-1**: a fresh `run.sh` pauses at `dependency_classification`'s `SPAWN_MANIFEST` and exits 0, so `runShObjectsManifestOnly.test.mjs` must prepare a run dir (task.json with init/dependency_classification/profile_collection completed, `objects_to_create/` via `installObjectsManifest` from the fixture, `context/inventory_reuse_manifest.json`, `context/qa_plan_input.md`) and call `run.sh --resume <key> --objects-manifest-only`; the flag must skip the browser preflight exactly like `DRY_RUN` does (run.sh ~731-734). Model: `runShDryRun.test.mjs`.
- **run.sh** rejects unknown `--*` options (exit 1, ~651-655); the flag needs a `case` arm + usage + `RUN_FLAG_NAMES`. Do not edit `cliFlagTable.mjs`.
- **SKILL.md ratchet**: exactly 620/620 lines (`skillMdLineCount.test.mjs`); `## Screenshot Hygiene` is protected by `skillMdContent.test.mjs` (`manual Stage 6 mark` regex) — relocate `## Cost Tracking` (12 lines, unprotected) instead. New protocol paragraph `type: "test_objects_decision"` goes in the Stage 4.5 section.
- **Ratchet tests to update for the 14th stage**: `workflowState.test.mjs` (10→11 stages; line ~346 `planIdx === profIdx+1`), `stageDispatchTable.test.mjs` ('thirteen'→'fourteen'), `stagePipeline.test.mjs`, `stageDeclaredIo.test.mjs`, `stageTraceDeclaredInputs.test.mjs` (`toHaveLength(13)`), `stageLegend.test.mjs`, `stageLegendDoc.test.mjs` (run `node skills/qa-browser-test/scripts/lib/docs/applyStageLegend.mjs`, then hand-edit "thirteen" prose in `reference/stage-legend.md` and the `S1-S10` comment in `stageLegendNotes.mjs`).
- **Legacy resume**: `loadState` seeds new stage keys `pending`; Stage 2.7 must skip with `downstream_stage_started` when approval is completed/skipped or object_creation/execution ≠ pending, otherwise an approved legacy run would be re-gated (XS-5).
- **Stage 5 re-enters on every resume** (SpawnSignal after dispatch) — apply decisions once per `decisions_sha256` guarded by an `events.jsonl` `test_object_decisions_applied` record (CI-2). `reuse_inventory` on an already-reused entry with the same oid must be a no-op and must not rewrite `source` (XS-1).
- **Digest dialect**: only `sha256Bytes(canonicalLeanJson(..))` from `lib/canonical-json.mjs` via `testObjectManifestDigest`; `generated_at` is inside the digest on purpose.
- Stage 2.7 **never** writes `test_objects_decisions.json`; precedence is JSON → edited `.md` (persist only if it differs from defaults) → defaults (packet `sharedContracts.decisionInput`).
- `readObjectsManifest` for S1.3 must come from `objectsManifest.mjs` (returns `null` on `OBJECTS_MISSING`), not `objectsRepository.mjs` (throws).
- `existing source enum` is `seed | audit_inferred | derived_from_plan | inventory` (template lines 74-80); add `operator`, never `'classifier'`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git status --short && git log --oneline -4 && node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s1-work-items.json --root . && npx vitest run skills/qa-browser-test/scripts/test/object-provisioning
```

## Fresh-session prompt (paste verbatim)

> Continue Stage 1 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` in the kept
> worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills` (branch
> `fix/qbt-object-manifest-continuation-s1`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` first, then the packet
> `docs/plans/qbt-object-manifest-continuation/s1-work-items.json` (`sharedContracts` + S1.3, S1.4,
> S1.5) and `s1-readiness-review.md`. S1.1 and S1.2 are committed. Implement S1.3 → S1.4 → S1.5 in
> order, strict TDD, one implementer subagent per item, one commit per item with the messages in the
> handoff's "Remaining" list; honour every Gotcha. Then run A6, capture E1/E2 evidence, refresh the
> handoff and stop before `/stage-done` for my review. Do not push, do not merge, do not touch other
> worktrees or `output/`.
