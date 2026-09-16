# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-16T08:18:51Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1 and Stage 2 are closed.** Do not start Stage 3 in
the session that closed Stage 2.

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@017c3d915862dd603c64f98374f1f500e4ca42f62c3868f5f93250848f35fe18`
- Closed packet: `docs/plans/qbt-object-manifest-continuation/s2-work-items.json@b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` (revision 2)
- Active or just closed: **Stage 2 — Exclusive fixtures for mutating units** (closed)
- Work-item IDs: `S2.1, S2.2, S2.3, S2.4, S2.5`
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`
- Integration branch: `fix/qbt-object-manifest-continuation` (head `6a7e3b61f` = merge of PR #879)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: `Stage 3 — Same-run continuation with scope segments` (not started)
- Next milestone (verbatim): "`--continue <KEY> --scenario <expr>` on a completed run appends a segment to `execution_scope.json`, leaves prior results untouched, re-opens the manifest gate only for aliases new to the union, provisions only new clones, and regenerates `final_report.md` / `reverification_report.md` over the union; a differing `plan_sha256` or `env_build_identity` refuses with a named reason."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s2` (merged)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/879 (MERGED into `fix/qbt-object-manifest-continuation`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` | `b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s2-work-items.json --root .` | `ready: true`, `issues: []` | `user-message:confirm and /stage-done` |
| A1 this-turn | accessMode + parseQaPlan | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs skills/qa-browser-test/scripts/test/test-plan/parseQaPlan.test.mjs` | 2 files / 24 passed, exit 0 | same |
| A2 this-turn | exclusiveCloneFreeze | — | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/exclusiveCloneFreeze.test.mjs` | 1 passed, exit 0 | same |
| A3 this-turn | manifestSchemaCompat | — | same + `git diff --stat -- skills/qa-browser-test/scripts/lib/coverage-contract` | 11 passed; empty coverage-contract diff | same |
| A4 this-turn | object-provisioning + Stage 2.7/4.5 | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning skills/qa-browser-test/scripts/test/pipeline/testObjectManifestStage.test.mjs skills/qa-browser-test/scripts/test/pipeline/testObjectDecisionsGate.test.mjs` | 44 files / 679 passed, exit 0 | same |
| A5 this-turn | clone recipe + unit-commit | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/cloneRecipe.test.mjs skills/qa-browser-test/scripts/test/unit-commit skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs` | 33 files / 588 passed, exit 0 | same |
| A6 this-turn | progressScaffold pin | — | `npx vitest run skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs` | 33 passed, exit 0 | same |
| E1 | `docs/handoffs/evidence/qbt-object-manifest/s2/diversity-before-after.md`, `s2/test_objects_manifest.md` | `01ffe8f39e869a064707b6cf680539dac87b00d13e86ff8004c11725f102f5f0`, `16c0eda8729e16d90864912bf9cd5317e99312dceeb21be40025e8f9702a0cfd` | S1 vs S2.3 render | 26→59 rows, 0 warnings, 33 clones, `RPT_NormalObjectPrompt__x36` / `clone_from_inventory` | same |
| E2 | `s2/objects_aggregate_after_clones.json`, `s2/freeze-after-clones.json` | `2191e1f6bd9d9cbec29bb528aff01b5a509ef6cf8f179fd4a678694593d66ef9`, `964a6a593006be7a2068cd518f1c3df2c719515bd1afea7a7f3a74d1a929d1bb` | `applyExclusiveClones` + `buildManifest` | 33 `source: 'clone'`; scenario-36 → `RPT_NormalObjectPrompt__x36`; 5 groups; 162 units | same |
| Evidence tree | five S2 evidence files (canonical JSON map of path→sha256) | `a350ddd66dbfc04938a2bbc90e4ecbea5dafd3438cb3459221146d148aa6a94b` | sha256(canonical `{path:fileSha256}`) | bound through gate/checkpoint/receipt | same |
| Pre-merge checkpoint | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s2/pre-merge-checkpoint.json` | `13bbc7218bd422b95e04a7204efcb6b8ec372181cc134002fc43746101d471a5` | write/hash/readback before merge | external; not committed | same |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1). Stage 2 A6 is the progressScaffold pin (exit 0 this turn), not that umbrella.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] A1–A6 re-run this turn, all exit 0
- [x] E1/E2 captured and operator-confirmed (`user-message:confirm and /stage-done`)
- [x] Packet gate `ready: true`, issues `[]`
- [x] Pre-merge checkpoint hashed and read back
- [x] Transition receipt `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`

## Remaining (ordered)

1. [ ] Fresh session: create `fix/qbt-object-manifest-continuation-s3` from integration `6a7e3b61f` and execute Stage 3 of the parent plan (packet for S3.1–S3.2 is not yet written).

## Deviations

- Plan's literal Stage 2 text superseded by packet rev 2 (operator-approved OD-1/OD-2).
- F8 serializer two-line Fixture follow-up remains outside Stage 2.
- Whole-skill `cp -Rpc` environment failures remain; they are not Stage 2 A6.

## Awaiting human confirmation

- none

## Transition repair

- none

## Gotchas & landmines

- Next PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`.
- Stage 2.7 still never writes `test_objects_decisions.json`.
- Do not start Stage 3 in the Stage 2 closure session.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation && git pull --ff-only && git switch -c fix/qbt-object-manifest-continuation-s3
```

Then read Stage 3 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` in a **new** session. Do not continue here.

## Fresh-session prompt (paste verbatim)

> Stage 2 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is closed (PR #879,
> merge `6a7e3b61f3124eaefcaea16c2e352edde95b5f50`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` and
> `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, integration branch
> `fix/qbt-object-manifest-continuation`. Create `fix/qbt-object-manifest-continuation-s3` from
> that integration head and execute Stage 3 (same-run continuation with scope segments). Milestone:
> `--continue <KEY> --scenario <expr>` on a completed run appends a segment to
> `execution_scope.json`, leaves prior results untouched, re-opens the manifest gate only for
> aliases new to the union, provisions only new clones, and regenerates `final_report.md` /
> `reverification_report.md` over the union; a differing `plan_sha256` or `env_build_identity`
> refuses with a named reason. PR target is `fix/qbt-object-manifest-continuation`, never `main`.
> Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.
