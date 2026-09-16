# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T08:03:00Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1 is closed; Stage 2 implementation is complete and
unmerged** (S2.1–S2.5 on `fix/qbt-object-manifest-continuation-s2`).

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@017c3d915862dd603c64f98374f1f500e4ca42f62c3868f5f93250848f35fe18` (Stage 2 section rewritten to the S2 packet; OD-1/OD-2 approved)
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s2-work-items.json@b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` (revision 2; `check-readiness.mjs` → `ready: true`, 0 issues)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s2-readiness-review.md@f0117ac66809a52165247257f0fbf5fff29755f7c4f8f4437f0916a407e72300` (CI-1..28, OR-1, XS-1..7 dispositioned)
- Active or just closed: **Stage 2 — Exclusive fixtures for mutating units** (implementation complete; not merged)
- Work-item IDs: `S2.1, S2.2, S2.3, S2.4, S2.5` (all implemented; TDD; one implementer per item)
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`; planning conversation `deca145c-d921-4f21-bd01-7dd29e313dab`; implementation conversation `1770bf52-24a2-4268-a7c6-e3fd82dc5d08`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json` (not yet written — Stage 2 is open until `/stage-done`)
- Integration branch: `fix/qbt-object-manifest-continuation` (head `eb891f2a4`)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: `Stage 3 — Same-run continuation with scope segments` (do not start until Stage 2 `/stage-done` merges)
- Next milestone (verbatim): "`--continue <KEY> --scenario <expr>` on a completed run appends a segment to `execution_scope.json`, leaves prior results untouched, re-opens the manifest gate only for aliases new to the union, provisions only new clones, and regenerates `final_report.md` / `reverification_report.md` over the union; a differing `plan_sha256` or `env_build_identity` refuses with a named reason."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only, do not stack on or modify. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists in the worktree; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s2` (pushed; tracks `origin/fix/qbt-object-manifest-continuation-s2`; implementation `b221aac50`)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/879 (base `fix/qbt-object-manifest-continuation`, never `main`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` | `b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s2-work-items.json --root .` | `ready: true`, `issues: []` | operator "agree with the two decisions" 2026-09-16 |
| Cold implementer review | `docs/plans/qbt-object-manifest-continuation/s2-readiness-review.md` | `f0117ac66809a52165247257f0fbf5fff29755f7c4f8f4437f0916a407e72300` | independent subagent over packet rev 1 + checkout `eb891f2a4` | 3 blockers + 25 findings, all dispositioned in rev 2 | recorded; operator approved OD-1/OD-2 |
| S2.1 input | `skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/qa_plan_input.sanitized.md` | `d8cd2ab064b048db61d0aa2ecf6faa8dc3c172ed55c4aa0fb246a57be7a63f92` | `sed` redaction of the 44cca384 `context/qa_plan_input.md`; `parseQaPlan` over it reproduces committed `scenarios.json` ids/titles/steps | committed `8dd6fe2c9` | packet `sharedContracts.fixtureInputs` |
| A1 isolation + Fixture isolation parse | `skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs`, `scripts/test/test-plan/parseQaPlan.test.mjs` | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs skills/qa-browser-test/scripts/test/test-plan/parseQaPlan.test.mjs` | 2 files / 24 passed | pending operator eyeball of E1 |
| A2 exclusive clone freeze | `skills/qa-browser-test/scripts/test/coverage-contract/exclusiveCloneFreeze.test.mjs` | — | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/exclusiveCloneFreeze.test.mjs` | 1 passed; 33 clones; 0 shared mutated fixtures; 56 `fixture_name`; 5 groups; units/`expected_counts` unchanged | E2 JSON |
| A3 legacy freeze bytes | `skills/qa-browser-test/scripts/test/coverage-contract/manifestSchemaCompat.test.mjs` | — | same + `git diff --stat -- skills/qa-browser-test/scripts/lib/coverage-contract` | 11 passed; empty coverage-contract diff | R3 |
| A4 manifest clones + diversity | `skills/qa-browser-test/scripts/test/object-provisioning`, `scripts/test/pipeline/testObjectManifestStage.test.mjs`, `testObjectDecisionsGate.test.mjs` | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning skills/qa-browser-test/scripts/test/pipeline/testObjectManifestStage.test.mjs skills/qa-browser-test/scripts/test/pipeline/testObjectDecisionsGate.test.mjs` | 44 files / 679 passed | E1 |
| A5 Stage 5 clone recipe | `cloneRecipe.test.mjs`, `scripts/test/unit-commit`, `objectCreatorBuilder.test.mjs` | — | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/cloneRecipe.test.mjs skills/qa-browser-test/scripts/test/unit-commit skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs` | 33 files / 588 passed | R4 |
| A6 fragment Fixture line | `skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs` | — | `npx vitest run skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs` | 33 passed; scenario-36 units render `**Fixture:** RPT_NormalObjectPrompt__x36`; `progressScaffold.mjs` unchanged | R3 fragment |
| E1 diversity before/after | `docs/handoffs/evidence/qbt-object-manifest/s2/diversity-before-after.md`, `s2/test_objects_manifest.md` | `01ffe8f39e869a064707b6cf680539dac87b00d13e86ff8004c11725f102f5f0`, `16c0eda8729e16d90864912bf9cd5317e99312dceeb21be40025e8f9702a0cfd` | S1 evidence vs S2.3 `--objects-manifest-only` render | before 26 rows / 2 warnings / 22 mutators on `RPT_NormalObjectPrompt`; after 59 rows / 0 warnings / 33 clones / diversity table | pending operator eyeball |
| E2 rewritten aggregate + freeze | `docs/handoffs/evidence/qbt-object-manifest/s2/objects_aggregate_after_clones.json`, `s2/freeze-after-clones.json` | `2191e1f6bd9d9cbec29bb528aff01b5a509ef6cf8f179fd4a678694593d66ef9`, `964a6a593006be7a2068cd518f1c3df2c719515bd1afea7a7f3a74d1a929d1bb` | `applyExclusiveClones` + `buildCloneCreationSteps` then `buildManifest` | 33 `source: 'clone'`; scenario-36 checks all `RPT_NormalObjectPrompt__x36`; `fixture_groups.length === 5`; 162 units | pending operator eyeball |
| QBT skill suite (env) | `docs/handoffs/evidence/qbt-object-manifest/s2/vitest-stage2.txt` | `d3e87d3689dbd96ad97602f206e0acfde9faa831dfaa74e17ccc98c6d77dfafd` | `npx vitest run skills/qa-browser-test 2>&1 \| tee …/vitest-stage2.txt` | 5 files failed / 424 passed / 1 skipped; 6 tests failed / 6252 passed / 11 skipped — all 6 are `createStrategyTestRepoFixture` `cp -Rpc` extended-attribute errors | accepted in Stage 1 as environment |
| Isolation + bats | — | — | `npm run test:isolation`; `npm run test:bash`; `npm run test:bash:cleanup` | isolation 12 suites; bats 165; cleanup 13 passed | quality gates |
| QBT ratchet | `test-support/tests/qbtRatchetGate.test.mjs` | — | `npx vitest run test-support/tests/qbtRatchetGate.test.mjs` | 4 passed; `objectCreatorBuilder.mjs` 362/362; `depClassifierBuilder.mjs` 228/229; `parseQaPlan.mjs` 343/376; SKILL.md 614/620 | ratchet |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` state `MERGED` (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `not-yet-merged` | pending `/stage-done` |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4; run tests with `npx vitest run <paths>` from the repo root.
- No live BCIN-9446 browser run is needed for Stage 2; proof is unit/integration tests over the sanitized fixture.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1 as environment). Full `npm test` vitest gate would re-hit those 6 failures; isolation/bats/cleanup were run separately and passed.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Branch `fix/qbt-object-manifest-continuation-s2` created from integration head `eb891f2a4`
- [x] Stage 2 packet rev 2 written, cold-implementer + cross-stage reviewed, checker `ready: true` — commits `b1f6fbcca`, `b94905c7e`
- [x] OD-1 (mint at Stage 2.7 by binding rewrite) and OD-2 (`Fixture isolation:` plan declaration) approved by operator 2026-09-16
- [x] Parent plan Stage 2 section, index items 6–10 and decision rows aligned with the packet
- [x] S2.1 orchestrator-supplied input `qa_plan_input.sanitized.md` committed — `8dd6fe2c9`
- [x] S2.1 isolation derivation + `Fixture isolation:` parse — A1 24 passed
- [x] S2.2 exclusive clone minting; freeze consumes rewritten aggregate unchanged — A2/A3
- [x] S2.3 Stage 2.7 wiring, clone rows, diversity, `clone_from_inventory`, `reference/fixture-isolation.md`, SKILL.md 614/620 — A4, E1
- [x] S2.4 Stage 5 Save-As recipe, always-run `resolveCloneRoutesOnce`, oid fold, `CLONE_COMPONENT_MISSING` — A5
- [x] S2.5 progressScaffold characterization pin; E1/E2 artifacts — A6; `progressScaffold.mjs` not changed

## Remaining (ordered)

1. [x] Push `fix/qbt-object-manifest-continuation-s2` and open PR to `fix/qbt-object-manifest-continuation` — https://github.com/xuyin_mstr/qa-skills/pull/879
2. [ ] Operator eyeball E1 (`diversity-before-after.md`, `s2/test_objects_manifest.md`) and E2 (33 clone entries; scenario-36 freeze names `RPT_NormalObjectPrompt__x36`; groups 2→5).
3. [ ] `/stage-done` with receipt `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json` (merges PR #879 into the integration branch). Do not start Stage 3 in the same root session.

## Deviations

- Plan's literal Stage 2 text superseded by packet rev 2 (operator-approved): clones minted at Stage 2.7 by rewriting `objects_to_create` bindings (not in the freeze); override is `Fixture isolation: shared|exclusive` (not a capability token — QPO's `fixtureCompatibilityContract.mjs` would flag it); alias `<base>__x<NN>` per (scenario, surface) instead of `<alias>__<unit-short-id>` per unit; groups become one per iteration-bound (surface, mode, clone) triple (5 on the 9446 shape), promoting 3 formerly-conditional consumption checks to required canaries.
- Stage 2 has five work items (S2.1–S2.5), not four; plan index renumbered (S3.1 is now item 11).
- F8 re-characterised: the 44cca384 fragment fixture value was on the line after `**Fixture:**`, not blank — a serializer follow-up outside Stage 2; S2.5 only pins the clone alias on the line.
- `SHARED_MUTATION_THRESHOLD` stays 3 (plan line 128); after minting it can fire only for forced-shared mutators.
- Full-repo `npm test` vitest gate was not re-run after the captured QBT suite: the only failing tests in `npx vitest run skills/qa-browser-test` are the Stage-1-accepted `cp -Rpc` environment failures (6 tests). Isolation, bats, and cleanup gates passed.

## Awaiting human confirmation

- E1/E2 eyeball of `docs/handoffs/evidence/qbt-object-manifest/s2/` (diversity 26→59 rows, 0 `SHARED_MUTABLE_FIXTURE`, clone `RPT_NormalObjectPrompt__x36`, freeze groups 5). Required before `/stage-done` (skill step 3 informed confirmation).

## Transition repair

- none

## Gotchas & landmines

- Next PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do NOT edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`; R3 is proven by feeding the rewritten aggregate through the existing `buildManifest`. A3 empty diff still holds after S2.1–S2.5.
- `updateObjectsManifestLocked` requires the caller to hold `withCommitLock`; use `updateObjectsManifest` (mirrors `applyDecisionsOnce`). Both throw `OBJECTS_MIGRATION_REQUIRED` on a legacy `objects_to_create.json` → skip with `CLONE_APPLY_SKIPPED_LEGACY_LAYOUT`.
- `applyDecisionsOnce` is a no-op when `test_objects_decisions.json` is absent (the default path); clone routing runs in the always-run `resolveCloneRoutesOnce` (CI-3) after `applyDecisionsOnce` in `objectCreationStage.mjs`.
- `impliedDecisionOf` returns `clone_from_inventory` for `source: 'clone'`; `decisionStamp` silently returns null for unknown tokens — do not send `reuse_inventory` for clones.
- Completeness override (`CLONE_COMPONENT_MISSING` → `partial`) is applied after `updateEntryStatus` because `objectsManifest` derives status from components and ignores a conflicting scalar status.
- Stage 2.7 still never writes `test_objects_decisions.json`.
- SKILL.md 614/620; `objectCreatorBuilder.mjs` 362/362 (import swapped for a comment to stay under the ratchet); `cloneSection('')` for non-clone prompts.
- Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` must stay untracked.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation-s2 && gh pr view 879
```

Then, after operator E1/E2 confirmation, `/stage-done` with receipt `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`. Do not start Stage 3 in that session.

## Fresh-session prompt (paste verbatim)

> Stage 2 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is implemented on
> `fix/qbt-object-manifest-continuation-s2` (S2.1–S2.5, A1–A6 green). PR
> https://github.com/xuyin_mstr/qa-skills/pull/879 targets `fix/qbt-object-manifest-continuation`.
> Read `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` and eyeball
> `docs/handoffs/evidence/qbt-object-manifest/s2/{diversity-before-after.md,test_objects_manifest.md,objects_aggregate_after_clones.json,freeze-after-clones.json}`.
> Worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`. After confirming E1/E2,
> run `/stage-done` with receipt `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`.
> Never merge to `main`. Do not start Stage 3. Do not touch other worktrees or
> `output/qa-browser-test/BCIN-9446/**`.
