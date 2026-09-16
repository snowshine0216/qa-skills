# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T13:41:11Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–3 are closed. Stage 4 S4.1–S4.2 are implemented
and verified (packet rev 3); not yet merged / stage-done.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@48081bd46f586c857e11ae6870b5b266171fb7234a58874473f04c6a480693ff`
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s4-work-items.json@3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` (revision 3)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s4-readiness-review.md@e92786ccb2b44c054b36e183f99e7050ac619c0b0c2fc081dd50b1fa8ee500ff`
- Closed packet (previous stage): `docs/plans/qbt-object-manifest-continuation/s3-work-items.json@eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` (revision 3)
- Active: **Stage 4 — First-class run invalidation** (implemented; awaiting PR + `/stage-done`)
- Work-item IDs: `S4.1, S4.2`
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s3.json` (S3 close; no S4 receipt yet)
- Integration branch: `fix/qbt-object-manifest-continuation` (head `fcc301bfb`; contains merge `18e36514a` of PR #882)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills` (branch `fix/qbt-object-manifest-continuation-s4`)
- Next stage: Stage 5 after Stage 4 close
- Next milestone (verbatim): "`--invalidate <KEY> --reason-file <path>` marks a run invalidated in `run.json` and `INVALIDATED.md` without moving it; `--resume`, `--continue`, and `--reuse-plan-from` refuse it with `source_invalidated`; `show-status` lists invalidated runs separately and recognises legacy hand-moved dirs (`invalidated-*`, `MOVED.md`, and minted runs renamed under `runs/`) and leaves migrated `legacy-*` runs active."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s4`
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/883 — target `fix/qbt-object-manifest-continuation`, never `main`

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet rev 3 ready | `docs/plans/qbt-object-manifest-continuation/s4-work-items.json` | `3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s4-work-items.json --root .` | `ready: true`, `issues: []` | operator `confirm` of OD-S4-3 / OD-S4-6 2026-09-16 |
| S4.1 runner | `docs/handoffs/evidence/qbt-object-manifest/s4/vitest-stage4.txt` | `daf59ebde87d33301fb917a796ebd6555f753095eb1845e1a6b383caa513d79e` | S4.1 packet `runnerCommand` | 10 files / 126 tests pass; `bash -n skills/qa-browser-test/scripts/run.sh` clean | pending stage-done |
| S4.2 runner + second command | same | same | S4.2 `verification.commands` (11-file runner 51/51; second command 61 files / 760 tests) | exit 0 | pending stage-done |
| E1 INVALIDATED.md | `docs/handoffs/evidence/qbt-object-manifest/s4/INVALIDATED.md` | `89af86ff53892662e9a401297432cfcc730f8609af14a4b372e0ed2663ccb69c` | `QBT_S4_EVIDENCE_DIR=docs/handoffs/evidence/qbt-object-manifest/s4 npx vitest run …` | reason text, sha, do-not-resume sentence | pending eyeball |
| E1 run.json | `docs/handoffs/evidence/qbt-object-manifest/s4/run.json` | `b03e72c4459f3ac6729b6a23249a835701339afb0651f169043861b250e67d17` | same | marker beside unchanged `finalized_at` `2026-09-16T09:00:00.000Z` | pending eyeball |
| A4 show-status | `docs/handoffs/evidence/qbt-object-manifest/s4/show-status.txt` | `13afa50f0ec736643f46433daca370b853415ca1e21361ca1aa5eccf7d651a3d` | same | first-class + `strategy-test` renamed + `invalidated-review-*`; no `legacy-*` row | pending eyeball |
| E2 refusals | `docs/handoffs/evidence/qbt-object-manifest/s4/refusals.txt` | `40c9d0d98bf321e49b525745c5885d60bf40bf820f32391b92e51010c84e09fb` | same | four lines: runStage RUN_REFUSED, `--check` RUN_REFUSED, CONTINUATION_REFUSED (marker), plan_reuse.json skipped_reason | pending eyeball |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git merge-base --is-ancestor 18e36514a fcc301bfb` → ancestor |
| `fix/qbt-object-manifest-continuation-s4` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/883 | not-yet-merged | pending merge |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.1.10.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).
- qbt size ratchet is enforcing: `test-support/tests/qbtRatchetGate.test.mjs` vs `test-support/qbt-ratchet/baseline.json`. After S4: `showStatus.mjs` 405 / `main` 95 (was 412 / 108, still grandfathered); `stageDispatch.main` 50 / 50.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Operator `confirm` of OD-S4-3 (positive binding evidence) and OD-S4-6 (`invalidate --check` pre-flight) — packet rev 3, checker `ready: true`, `issues: []`
- [x] S4.1 implemented — `--invalidate` verb, marker, `--check`, show-status, run.sh wiring — 10 files / 126 tests
- [x] S4.2 implemented — `sourceIsInvalidated` / continue / runStage refuse `source_invalidated` — 11 files / 51 tests; second command 61 files / 760 tests
- [x] Plan-text amendments from `s4-readiness-review.md` applied
- [x] E1/E2 evidence captured under `docs/handoffs/evidence/qbt-object-manifest/s4/`
- [x] PR #883 opened into `fix/qbt-object-manifest-continuation`

## Decisions

Approved by operator 2026-09-16 (`confirm`, Stage 3): OD-1 defer, OD-5 fresh strategy-test run per
segment, OD-2 null `finalized_at` while a continuation is live; OD-3 / OD-4 adopted.

Stage 4 — **confirmed 2026-09-16** (user: "confirm and implement"):

- **OD-S4-3** — positive binding evidence only for `renamed_run_dir`.
- **OD-S4-6** — `invalidate <runDir> --check` read-only pre-flight at both bash sites.
- Non-material, adopted: OD-S4-1 stamp `finalized_at` + finalize provenance; OD-S4-2 refuse every stage; OD-S4-4 no lib/run-trace or strategy-test changes; OD-S4-5 different reason → `already_invalidated`.

## Awaiting human confirmation

- none (material ODs confirmed). Eyeball E1/E2 and `/stage-done` after the PR merges.

## Remaining (ordered)

1. [x] Open PR `fix/qbt-object-manifest-continuation-s4` → `fix/qbt-object-manifest-continuation` — https://github.com/xuyin_mstr/qa-skills/pull/883
2. [ ] Merge, then `/stage-done` with S4 evidence receipts.
3. [ ] Stage 5 — readable, object-resolving reports.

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
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && gh pr view 883
```

## Fresh-session prompt (paste verbatim)

> Stage 4 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is implemented,
> verified, and opened as https://github.com/xuyin_mstr/qa-skills/pull/883 into
> `fix/qbt-object-manifest-continuation`. Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`. After merge, `/stage-done`.
> Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.
