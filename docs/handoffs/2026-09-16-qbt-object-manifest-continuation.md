# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-16T21:20:12Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–4 are closed. Stage 5 is next.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@48081bd46f586c857e11ae6870b5b266171fb7234a58874473f04c6a480693ff`
- Closed packet: `docs/plans/qbt-object-manifest-continuation/s4-work-items.json@3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` (revision 3)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s4-readiness-review.md@e92786ccb2b44c054b36e183f99e7050ac619c0b0c2fc081dd50b1fa8ee500ff`
- Just closed: **Stage 4 — First-class run invalidation**
- Work-item IDs: `S4.1, S4.2`
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s4.json`
- Integration branch: `fix/qbt-object-manifest-continuation` (head `6a3cc3fb8`; contains merge `6a3cc3fb8` of PR #883)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: **Stage 5 — Readable, object-resolving reports**
- Next milestone (verbatim): "For a 44cca384-shaped run the final report renders the 35 selected units in full and the 127 excluded units as a per-family one-line summary; matrix rows carry scenario titles; both reports contain a native "Test objects" table resolved from manifest bindings (inventory-reused and cloned alike); `campaign_report.md` rolls up runs and segments under the key dir."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s4` (merged)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/883 (MERGED into `fix/qbt-object-manifest-continuation`, never `main`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| S4.1 runner | `docs/handoffs/evidence/qbt-object-manifest/s4/vitest-stage4.txt` | `daf59ebde87d33301fb917a796ebd6555f753095eb1845e1a6b383caa513d79e` | S4.1 packet `runnerCommand` this turn | 10 files / 126 tests, exit 0; `bash -n skills/qa-browser-test/scripts/run.sh` clean | `user-message:confirm and /stage-done` |
| S4.2 runner | same | same | S4.2 packet `runnerCommand` this turn | 11 files / 51 tests, exit 0 | `user-message:confirm and /stage-done` |
| S4.2 second command | same | same | S4.2 `verification.commands[1]` this turn | 61 files / 760 tests, exit 0 | `user-message:confirm and /stage-done` |
| E1 INVALIDATED.md | `docs/handoffs/evidence/qbt-object-manifest/s4/INVALIDATED.md` | `89af86ff53892662e9a401297432cfcc730f8609af14a4b372e0ed2663ccb69c` | A1 CLI capture (`QBT_S4_EVIDENCE_DIR`) | reason text, sha, do-not-resume sentence | `user-message:confirm and /stage-done` |
| E1 run.json | `docs/handoffs/evidence/qbt-object-manifest/s4/run.json` | `b03e72c4459f3ac6729b6a23249a835701339afb0651f169043861b250e67d17` | same | marker beside unchanged `finalized_at` `2026-09-16T09:00:00.000Z` | `user-message:confirm and /stage-done` |
| A4 show-status | `docs/handoffs/evidence/qbt-object-manifest/s4/show-status.txt` | `13afa50f0ec736643f46433daca370b853415ca1e21361ca1aa5eccf7d651a3d` | same | first-class + `strategy-test` renamed + `invalidated-review-*`; no `legacy-*` row | `user-message:confirm and /stage-done` |
| E2 refusals | `docs/handoffs/evidence/qbt-object-manifest/s4/refusals.txt` | `40c9d0d98bf321e49b525745c5885d60bf40bf820f32391b92e51010c84e09fb` | same | four lines: runStage RUN_REFUSED, `--check` RUN_REFUSED, CONTINUATION_REFUSED (marker), plan_reuse.json skipped_reason | `user-message:confirm and /stage-done` |
| Evidence tree | `docs/handoffs/evidence/qbt-object-manifest/s4/` | `a787a3dbe0375e43d4364f3d3aecdf67717493080e8a1e688435199487a62599` | sorted path+file SHA-256 | bound through gate/checkpoint/receipt | `user-message:confirm and /stage-done` |
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s4-work-items.json` | `3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s4-work-items.json --root .` | `ready: true`, `issues: []` | `user-message:confirm and /stage-done` |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git merge-base --is-ancestor 18e36514a fcc301bfb` → ancestor |
| `fix/qbt-object-manifest-continuation-s4` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/883 | `6a3cc3fb8beab97f9984ac1d0b62f232e2af2b93` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.1.10.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).
- qbt size ratchet is enforcing: `test-support/tests/qbtRatchetGate.test.mjs` vs `test-support/qbt-ratchet/baseline.json`. After S4: `showStatus.mjs` 405 / `main` 95 (was 412 / 108, still grandfathered); `stageDispatch.main` 50 / 50.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Stage 4 S4.1–S4.2 merged — PR #883, merge `6a3cc3fb8`
- [x] Operator `confirm` of OD-S4-3 and OD-S4-6 — packet rev 3, checker `ready: true`, `issues: []`
- [x] A-rows this turn all exit 0 (S4.1 10/126; S4.2 11/51; umbrella 61/760; `bash -n` ok)
- [x] E1/E2 evidence captured under `docs/handoffs/evidence/qbt-object-manifest/s4/`
- [x] Pre-merge checkpoint hashed and read back under the primary checkout output root

## Decisions

Approved by operator 2026-09-16 (`confirm`, Stage 3): OD-1 defer, OD-5 fresh strategy-test run per
segment, OD-2 null `finalized_at` while a continuation is live; OD-3 / OD-4 adopted.

Stage 4 — **confirmed 2026-09-16** (user: "confirm and implement"):

- **OD-S4-3** — positive binding evidence only for `renamed_run_dir`.
- **OD-S4-6** — `invalidate <runDir> --check` read-only pre-flight at both bash sites.
- Non-material, adopted: OD-S4-1 stamp `finalized_at` + finalize provenance; OD-S4-2 refuse every stage; OD-S4-4 no lib/run-trace or strategy-test changes; OD-S4-5 different reason → `already_invalidated`.

## Awaiting human confirmation

- none

## Remaining (ordered)

1. [ ] Fresh session: create `fix/qbt-object-manifest-continuation-s5` from integration, write `s5-work-items.json` (S5.1–S5.3) and `s5-readiness-review.md`; do not implement until `check-readiness.mjs` `ready: true` and operator confirm.
2. [ ] Stage 5 — readable, object-resolving reports (S5.1–S5.3).

## Deviations

- Packet regex `/invalidated \((marker|…)\)/` does not match the specified continue detail `source run is invalidated and cannot be continued (<source>)`. Tests match `/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/`.
- `invalidatedRunMessage` lives in `runInvalidation.mjs` and is re-exported from `stageResumeGuards.mjs` (packet named the latter).
- `vitest-stage4.txt` is the vitest summary (61 files / 760 tests) because the second command was piped (non-TTY); file/test counts and exit 0 are present.
- Packet JSON was pretty-printed at rev 3 by `JSON.stringify` (formatting-only churn on unchanged fields).

## Transition repair

- none

## Gotchas & landmines

- PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`; `lib/run-trace` is read-only for Stage 4 (`parseRunId` import only).
- `latest_run_dir BCIN-9446` resolves TODAY to the hand-renamed, invalidated `runs/strategy-test` — `--continue BCIN-9446` and `--repro-report BCIN-9446` currently target it; with S4 they must now refuse `source_invalidated` before mutating. Do not run either against the primary checkout while testing.
- `lib/json-io.readJson` THROWS on a parse error (falls back only on ENOENT) — invalidation reads use `readJsonOrFailure`.
- The runStage guard sits BEFORE `preparePostCompletionLifecycle`; `stageDispatch.main` is 50 lines (the ratchet limit).
- `usage()` must keep the sentence matching `/Invalidated\s+runs are ineligible/` (`runShDryRun.test.mjs:38-43`).
- `run.sh` must NOT export `SCENARIO_FILTER` in continue mode (S3 CI-2).
- Migration-minted `legacy-*` dirs under `runs/` are NORMAL, active runs — never classify them invalidated by name.
- Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` — leave it alone.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch -c fix/qbt-object-manifest-continuation-s5
```

## Fresh-session prompt (paste verbatim)

> Stage 4 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is closed (PR #883,
> merge `6a3cc3fb8beab97f9984ac1d0b62f232e2af2b93`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` and the Stage 5 section of the
> plan. Worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, create branch
> `fix/qbt-object-manifest-continuation-s5` from `fix/qbt-object-manifest-continuation`. Write the
> Stage 5 `implementation-plan/v1` packet (`s5-work-items.json`) and readiness review. Do not
> implement until `check-readiness.mjs` reports `ready: true` and the operator confirms. PR target
> is `fix/qbt-object-manifest-continuation`, never `main`. Do not touch other worktrees or
> `output/qa-browser-test/BCIN-9446/**`.
