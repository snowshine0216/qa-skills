# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-16T11:53:13Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–3 are closed. Stage 4 is next and has no packet
yet.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@6e11cb0e1dcbcd3811034f3e438921c80c1fc6f6d1d56ad71c2fa08ac2ebd50a`
- Closed packet: `docs/plans/qbt-object-manifest-continuation/s3-work-items.json@eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` (revision 3)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s3-readiness-review.md`
- Just closed: **Stage 3 — Same-run continuation with scope segments**
- Work-item IDs: `S3.1, S3.2, S3.3, S3.4`
- Requirement IDs: `R1, R2, R3, R4, R5, R6, R7`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s3.json`
- Integration branch: `fix/qbt-object-manifest-continuation` (head `18e36514a`, contains merge `18e36514a` of PR #882)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: **Stage 4 — First-class run invalidation**
- Next milestone (verbatim): "`--invalidate <KEY> --reason-file <path>` marks a run invalidated in `run.json` and `INVALIDATED.md` without moving it; `--resume`, `--continue`, and `--reuse-plan-from` refuse it with `source_invalidated`; `show-status` lists invalidated runs separately and recognises legacy hand-moved dirs."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s3` (merged)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/882 (MERGED into `fix/qbt-object-manifest-continuation`, never `main`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| S3.1 A1/A2 | `docs/handoffs/evidence/qbt-object-manifest/s3/vitest-stage3.txt` | `12af3eaa499e0007f6843b958b6d55108b9e41522248d04611a89e7066ac4103` | `npx vitest run …/executionScope.test.mjs …/scopeSegments.test.mjs …/scopeScenarioIds.test.mjs` | 3 files / 23 tests, exit 0 | `user-message:confirm and /stage-done` |
| S3.2 | same | same | `npx vitest run …/scopeDeferral.test.mjs …/testObjectManifest.test.mjs …/testObjectManifestMd.test.mjs …/testObjectDecisionsApply.test.mjs …/testObjectDecisions.test.mjs …/testObjectManifestStage.test.mjs …/testObjectDecisionsGate.test.mjs …/expectedUsageKeys.test.mjs` | 8 files / 61 tests, exit 0 | `user-message:confirm and /stage-done` |
| S3.3 | same | same | `npx vitest run skills/qa-browser-test/scripts/test/continuation …/continuationState.test.mjs …/directVerbs.test.mjs …/stageResumeGuards.test.mjs …/runShContinue.test.mjs …/skillMdLineCount.test.mjs` + `bash -n skills/qa-browser-test/scripts/run.sh` | 10 files / 35 tests, exit 0; `bash -n` ok | `user-message:confirm and /stage-done` |
| S3.4 | same | same | `npx vitest run …/continuationE2E.test.mjs …/finalReportDispatch.test.mjs …/coverageContractE2E.test.mjs` | 3 files / 58 tests, exit 0 | `user-message:confirm and /stage-done` |
| E1 | `docs/handoffs/evidence/qbt-object-manifest/s3/execution_scope.json` | `1908cf6e78e81553e8eb015c2db4d40c404944524d94d83d4eb67beb25d4cbb0` | `QBT_S3_EVIDENCE_DIR=… npx vitest run …/continuationE2E.test.mjs` | 2 segments; `added_ids` / `added_scenario_ids` / `source_digest` present | `user-message:confirm and /stage-done` |
| E1 | `docs/handoffs/evidence/qbt-object-manifest/s3/run.json` | `5ab3841529e2de65d8db48e1c89c40b06263f42b0d9eee4c5d6376a28a1fa52e` | same | `continuations[]` length 1; `finalized_at` restamped | `user-message:confirm and /stage-done` |
| E1 | `docs/handoffs/evidence/qbt-object-manifest/s3/test_objects_manifest.md` | `0f13e6d3149cf5c9c85c5ed74915d4a67b7593ed396776429d9b6aca68242455` | same | Scope column; clone row selected | `user-message:confirm and /stage-done` |
| Evidence tree | `docs/handoffs/evidence/qbt-object-manifest/s3/` | `54f284e5743ad8b256a0d66c8f03b3b90c5b5b3774ef12ae25a18c1c3d28d48f` | sorted path+file SHA-256 | bound through gate/checkpoint/receipt | `user-message:confirm and /stage-done` |
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s3-work-items.json` | `eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s3-work-items.json --root .` | `ready: true`, `issues: []` | `user-message:confirm and /stage-done` |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Plan-text amendments at stage close (XS-20, XS-5, XS-10, XS-13, XS-18)
- [x] A-rows this turn all exit 0; E1 two segments + continuation record + Scope column
- [x] Pre-push ratchet green (162 files / 2807 tests)

## Decisions (approved by operator 2026-09-16, `confirm`)

- **OD-1 (S3.2)** — **defer**: Stage 2.7 stamps clones owned by out-of-scope scenarios `out_of_scope` / `EXECUTION_SCOPE_DEFERRED`; Stage 5 provisions only the frozen scope's clones; `--continue` un-defers the delta.
- **OD-5 (S3.3)** — **fresh strategy-test run per segment** under `<runDir>/strategy-test/segment-<kk>/`; `run.json` rebound; `knowledge_save` reopened.
- **OD-2 (S3.3)** — **null** `run.finalized_at` while a continuation is live (prior stamp in `continuations[k].superseded_finalized_at`).
- Non-material, adopted: OD-3 refuse v3 runs; OD-4 do not regenerate `improvement_suggestions.md` / re-run `github_issues`.

## Awaiting human confirmation

- none

## Remaining (ordered)

1. [ ] Fresh session: create `fix/qbt-object-manifest-continuation-s4` from integration, write `s4-work-items.json` (S4.1–S4.2) and `s4-readiness-review.md`; do not implement until `check-readiness.mjs` `ready: true` and operator confirm.
2. [ ] S4.2 must extend `sourceIsInvalidated` to the object marker + `task.status === 'invalidated'` (XS-5) so `--continue` and `--reuse-plan-from` refuse S4.1-invalidated runs.

## Deviations

- Plan's Stage 3 index originally listed two work items; the packet had four (S3.2 split). Plan text was amended at stage close.
- `continue` is a `LAZY_VERBS` direct verb (`lib/continuation/*.mjs`), not an `executionStage` entry, so `isCompletedShortCircuit` never intercepts it.
- `finalReportBuilder.mjs` was already over 200 lines before Stage 3 (grandfathered deferred assignment).

## Transition repair

- none

## Gotchas & landmines

- PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`.
- Stage 2.7 still never writes `test_objects_decisions.json`; on a continuation gate block the rebuilt manifest and carried decisions go to `continuation/pending/` (XS-3).
- `run.sh` must NOT export `SCENARIO_FILTER` in continue mode (CI-2).
- Reopened stages run at lifecycle attempt = segment index (CI-6).
- The S3.4 E2E may stub only the subagent, never `assertStrategyTestRunUsable` (CI-1 / XS-1).
- S1.1 named `source.objects_sha256` as the S3 delta-detection input; S3 detects the delta via `rows[].scope` previous-vs-current (XS-18).
- S4.2 must extend `sourceIsInvalidated` (XS-5); until then `--continue` will not refuse a run invalidated only by the Stage 4 object marker / `task.status === 'invalidated'`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch -c fix/qbt-object-manifest-continuation-s4
```

## Fresh-session prompt (paste verbatim)

> Stage 3 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is closed (PR #882,
> merge `18e36514a442658ff9105e25670548df36dc6d18`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` and the Stage 4 section of the
> plan. Worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, create branch
> `fix/qbt-object-manifest-continuation-s4` from `fix/qbt-object-manifest-continuation`. Write the
> Stage 4 `implementation-plan/v1` packet (`s4-work-items.json`) and readiness review. Do not
> implement until `check-readiness.mjs` reports `ready: true` and the operator confirms. PR target
> is `fix/qbt-object-manifest-continuation`, never `main`. Do not touch other worktrees or
> `output/qa-browser-test/BCIN-9446/**`.
