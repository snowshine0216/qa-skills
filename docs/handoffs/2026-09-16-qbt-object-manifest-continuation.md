# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-16T05:13:25Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1 is closed**.

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@97b21afb6f3fb1b75e0f4959956a39c105621bd9dfa721afff9a087943124362`
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s1-work-items.json@5e20a012bf1757141a5e45cdccb519a7b63e039495794ece7c398448334defae` (revision 2)
- Active or just closed: **Stage 1 — Human-reviewable test-object manifest gate** (closed)
- Work-item IDs: `S1.1, S1.2, S1.3, S1.4, S1.5`
- Requirement IDs: `R1, R2, R3, R4, R5`
- Root session ID: `none` (`operator-attested`; originating conversation `0a0bf8a6-a5fd-4989-baf0-9e75761deb62` is recorded only in `sessionObservabilityLimit`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s1.json`
- Integration branch: `fix/qbt-object-manifest-continuation`
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: `Stage 2 — Exclusive fixtures for mutating units`
- Next milestone (verbatim): "Freezing the 44cca384 plan yields one clone alias and one `fixture_group` per mutating unit (no `fixture_name` shared by two Save checks), `objects_to_create` carries the clone entries with `clone_of`, the `**Fixture:**` line in every unit fragment names the clone, and the manifest `.md` shows a diversity section; `buildManifestLegacy` output is byte-identical to today."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only, do not stack on or modify.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s1` (merged)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/877

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s1-work-items.json` | `5e20a012bf1757141a5e45cdccb519a7b63e039495794ece7c398448334defae` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s1-work-items.json --root .` | `ready: true`, exit 0, `issues: []` | operator "approve others" 2026-09-16; gate re-run after evidence commit 2026-09-16T05:06Z |
| A1 (S1.1) | packet A1 three-file runner | in `855bcfb57` | `npx vitest run …testObjectManifest.test.mjs …accessMode.test.mjs …inventoryReuseDispatch.test.mjs` | 3 files / 17 tests, exit 0 (this-turn 2026-09-16T05:01Z) | `user-message:confirm and /stage-done` |
| A2 (S1.2) | `testObjectManifestMd.test.mjs` | in `fbfadce20` | packet A2 command | 1 file / 8 tests, exit 0 | `user-message:confirm and /stage-done` |
| A3 (S1.3) | twelve-file runner | in `ab9e1b5df` | packet S1.3 `verification.commands[0]` | 12 files / 184 tests, exit 0 | `user-message:confirm and /stage-done` |
| A4 (S1.4) | four-file runner | in `6d02ad2f8` | packet A4 command | 4 files / 50 tests, exit 0 | `user-message:confirm and /stage-done` |
| A5 (S1.5) | two-file runner | in `d4b73d3f0` | packet A5 command | 2 files / 8 tests, exit 0 | `user-message:confirm and /stage-done` |
| A6 annotation fallout | BCIN-8194 gate + test | in `58f621ef9` | `npx vitest run …verifyBcin8194AnnotationExitGate.test.mjs` | 1 file / 29 tests, exit 0 | `user-message:confirm and /stage-done` |
| A6 whole skill suite | `skills/qa-browser-test` | wiring log + `/tmp/qbt-s1-a6-stagedone.txt` | `npx vitest run skills/qa-browser-test` | exit 1: 6 `cp -Rpc` failures in `createStrategyTestRepoFixture`; 418 files passed | `user-message:confirm and /stage-done` (environment split accepted) |
| E1 | `docs/handoffs/evidence/qbt-object-manifest/s1/test_objects_manifest.md` | `47f4d198cb4b852128a436e57531ecee68ccbf35a899ccc7f74cd2a66968d7e9` | render of sanitized 44cca384 fixture | 26 rows; `RPT_NormalObjectPrompt` mutate / 22 mutating; Decision column | `user-message:confirm and /stage-done` |
| E2 | `docs/handoffs/evidence/qbt-object-manifest/s1/spawn_manifest_test_objects.json` | `57cfe1398fe417e35b3a4d2800d22af9c8ba0d2f2d68aa4315e50143c3d2754e` | Stage 4.5 SpawnSignal | `type: test_objects_decision`, unresolved `RPT_NormalObjectPrompt` | `user-message:confirm and /stage-done` |
| Evidence tree | five packet artifacts under `docs/handoffs/evidence/qbt-object-manifest/s1/` | `b0a8c5d3be32f9adb4fce9bf02e49f60e1c15ad7cf916af5f0a6845e6b844c88` | sorted path+file SHA-256 | frozen through gate and merge | `user-message:confirm and /stage-done` |
| Pre-merge checkpoint | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s1/pre-merge-checkpoint.json` | `9bfb86a5e3d646fdacac89725e8ae37c5928324589381681a328e47765a6e091` | external; not committed | write/hash/readback matched | — |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `git merge-base --is-ancestor 1de8eeaa821f271488ce2d63cbc20cac5c32e91d origin/fix/qbt-object-manifest-continuation`; `gh pr view 877` state `MERGED` |

## Environment & ports

- Node ≥ 22.13 via nvm; vitest 4.1.10.
- No live BCIN-9446 browser run. Campaign data root remains `/Users/xuyin/Documents/Repository/qa-skills/output/`.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host; accepted as out of Stage 1 scope.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 implemented and merged — PR #877, merge `1de8eeaa8`
- [x] A1–A5 this-turn receipts exit 0
- [x] E1/E2 captured and operator-accepted
- [x] Packet gate `check-readiness.mjs` ready / exit 0
- [x] External pre-merge checkpoint hashed and read back
- [x] Stage PR merged to `fix/qbt-object-manifest-continuation` (not `main`)

## Remaining (ordered)

1. [ ] Fresh session: Stage 2 packet (`docs/plans/qbt-object-manifest-continuation/s2-work-items.json`) + readiness reviews before any Stage 2 code.
2. [ ] Create branch `fix/qbt-object-manifest-continuation-s2` from integration `1de8eeaa8` (after this handoff commit is on integration).

## Deviations

- `testObjectManifestRows.mjs` split to keep `testObjectManifest.mjs` under 200 lines.
- Manifest has two `SHARED_MUTABLE_FIXTURE` warnings (Normal + Template); A1 filters to Normal.
- A6 whole-suite exit 1 from `cp -Rpc` xattr/clonefile races; operator accepted.
- Gate schema is `implementation-plan/v1-readiness` (`check-readiness.mjs`), not `cdt-stage-contract/v1`, per plan §"Stage closure gate hook".

## Awaiting human confirmation

- none

## Transition repair

- none

## Gotchas & landmines

- Next PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not stack on `fix/qbt-9446-followups` or `codex/cdt-recovery-*`.
- BCIN-8194 `passingEvidence()` STAGES must stay TRACE_PIPELINE order (14 entries).
- Stage 2.7 never writes `test_objects_decisions.json`. Digest dialect remains `sha256Bytes(canonicalLeanJson(..))`.
- `readObjectsManifest` from `objectsManifest.mjs` (null on `OBJECTS_MISSING`).
- Source enum is `seed | audit_inferred | derived_from_plan | inventory | operator`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git fetch origin fix/qbt-object-manifest-continuation && git switch -c fix/qbt-object-manifest-continuation-s2 origin/fix/qbt-object-manifest-continuation
```

Then write `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` and run readiness reviews. Do not start Stage 2 code in the Stage 1 session.

## Fresh-session prompt (paste verbatim)

> Stage 1 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is closed (PR #877,
> merge `1de8eeaa821f271488ce2d63cbc20cac5c32e91d`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` and
> `docs/handoffs/receipts/qbt-object-manifest-continuation-s1.json`. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`. Integration branch
> `fix/qbt-object-manifest-continuation`. Create `fix/qbt-object-manifest-continuation-s2` from
> that integration head, then write and review the Stage 2 packet
> `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` before any Stage 2 code.
> Do not target `main`. Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.
