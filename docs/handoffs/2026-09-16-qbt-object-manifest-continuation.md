# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T06:22:34Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stage 1 is closed; Stage 2 is planned and approved,
implementation NOT started.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@017c3d915862dd603c64f98374f1f500e4ca42f62c3868f5f93250848f35fe18` (Stage 2 section rewritten to the S2 packet; OD-1/OD-2 approved)
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s2-work-items.json@b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` (revision 2; `check-readiness.mjs` → `ready: true`, 0 issues)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s2-readiness-review.md@f0117ac66809a52165247257f0fbf5fff29755f7c4f8f4437f0916a407e72300` (CI-1..28, OR-1, XS-1..7 dispositioned)
- Active or just closed: **Stage 2 — Exclusive fixtures for mutating units** (active: planning complete, no work item implemented)
- Work-item IDs: `S2.1, S2.2, S2.3, S2.4, S2.5` (dependency order: S2.1 → S2.2 → S2.3 → {S2.4, S2.5})
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`; planning conversation `deca145c-d921-4f21-bd01-7dd29e313dab`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json` (not yet written — Stage 2 is open)
- Integration branch: `fix/qbt-object-manifest-continuation` (head `eb891f2a4`)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: `Stage 2 — Exclusive fixtures for mutating units` (implementation)
- Next milestone (verbatim): "Running Stage 2.7 over the 44cca384 shape rewrites every mutating binding to an exclusive clone alias `<base>__x<NN>` (33 clones for the 33 bound mutating scenarios; 0 fixtures left mutated by two scenarios), `objects_to_create` carries the clone entries with `clone_of`, the manifest `.md` shows clone rows, a \"Fixture diversity\" section and 0 `SHARED_MUTABLE_FIXTURE` warnings, the unchanged freeze yields `checks[].fixture_name` = clone alias with units and `expected_counts` byte-identical, every bound unit fragment names its clone on one `**Fixture:**` line, Stage 5 provisions clones by Save As with the verified oid on the entry, and `buildManifestLegacy` output is byte-identical to today."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only, do not stack on or modify. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists in the worktree; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s2` (local only, **not pushed**; 5 commits ahead of integration `eb891f2a4` — 3 plan/review, 1 fixture input `8dd6fe2c9`, 1 this handoff; verify with `git log --oneline eb891f2a4..fix/qbt-object-manifest-continuation-s2`)
- PR/ref: none (open against `fix/qbt-object-manifest-continuation` when Stage 2 code is done; never `main`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet readiness | `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` | `b0cd87533f5069e066f77c61424427b2f97742770b5e97dc7391c40b2a4529be` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s2-work-items.json --root .` | `ready: true`, `issues: []` | operator "agree with the two decisions" 2026-09-16 |
| Cold implementer review | `docs/plans/qbt-object-manifest-continuation/s2-readiness-review.md` | `f0117ac66809a52165247257f0fbf5fff29755f7c4f8f4437f0916a407e72300` | independent subagent over packet rev 1 + checkout `eb891f2a4` | 3 blockers + 25 findings, all dispositioned in rev 2 | recorded; operator approved OD-1/OD-2 |
| S2.1 input | `skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/qa_plan_input.sanitized.md` | `d8cd2ab064b048db61d0aa2ecf6faa8dc3c172ed55c4aa0fb246a57be7a63f92` | `sed` redaction of the 44cca384 `context/qa_plan_input.md` (tec-l-1183620 → library.example.test; strategyagile.atlassian.net → jira.example.test; microstrategy.atlassian.net → wiki.example.test); `parseQaPlan` over it reproduces the committed `scenarios.json` ids/titles/steps with 0 diffs | committed `8dd6fe2c9` | packet `sharedContracts.fixtureInputs` |
| Freeze simulation (planning) | none (numbers recorded in packet S2.2 `currentBehaviorEvidence`) | — | node session: rewrite the 65 mutating bindings, run unchanged `buildManifest` | units/`expected_counts` identical; 33 clone aliases; 0 shared mutated fixtures; 56 distinct `fixture_name`; groups 2 → 5 | informs RED assertions; to be reproduced by `exclusiveCloneFreeze.test.mjs` |
| A1–A6, E1–E2 (Stage 2) | per packet | none | not run | `open` | pending implementation |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` state `MERGED` (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | none | `not-yet-merged` | pending |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4; run tests with `npx vitest run <paths>` from the repo root.
- No live BCIN-9446 browser run is needed for Stage 2; proof is unit/integration tests over the sanitized fixture.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1 as environment).

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Branch `fix/qbt-object-manifest-continuation-s2` created from integration head `eb891f2a4`
- [x] Stage 2 packet rev 2 written, cold-implementer + cross-stage reviewed, checker `ready: true` — commits `b1f6fbcca`, `b94905c7e`
- [x] OD-1 (mint at Stage 2.7 by binding rewrite) and OD-2 (`Fixture isolation:` plan declaration) approved by operator 2026-09-16
- [x] Parent plan Stage 2 section, index items 6–10 and decision rows aligned with the packet
- [x] S2.1 orchestrator-supplied input `qa_plan_input.sanitized.md` committed — `8dd6fe2c9`

## Remaining (ordered)

1. [ ] Fresh session: implement **S2.1** per packet (TDD; RED first). Includes `regenerate.mjs` + regenerated `scenarios.json` + README fix (CI-2).
2. [ ] Implement **S2.2** (`exclusiveClones.mjs`, `cloneSteps.mjs`, `exclusiveCloneApply.mjs`; `exclusiveCloneFreeze.test.mjs` must reproduce 33 / 65 / 56 / 5 with `manifestBuilder.mjs` untouched).
3. [ ] Implement **S2.3** (Stage 2.7 wiring under `updateObjectsManifest`, clone rows, diversity, `clone_from_inventory`, `reference/fixture-isolation.md`, SKILL.md lines 44 + 402 within 620 lines; `render-manifest.mjs` evidence).
4. [ ] Implement **S2.4** (`cloneRecipe.mjs`, always-run `resolveCloneRoutesOnce` in `objectCreationStage.mjs`, `testObjectDecisionsApply.mjs` clone branch, oid fold + `CLONE_COMPONENT_MISSING` in `commitObjectManifestSync.mjs`, inventory-reuse guard).
5. [ ] Implement **S2.5** (progressScaffold characterization pin; write `docs/handoffs/evidence/qbt-object-manifest/s2/{diversity-before-after.md,test_objects_manifest.md,objects_aggregate_after_clones.json,freeze-after-clones.json,vitest-stage2.txt}`).
6. [ ] Run plan A1–A6, `npm test`, capture E1/E2; push branch; PR to `fix/qbt-object-manifest-continuation`; `/stage-done` with receipt `docs/handoffs/receipts/qbt-object-manifest-continuation-s2.json`.

## Deviations

- Plan's literal Stage 2 text superseded by packet rev 2 (operator-approved): clones minted at Stage 2.7 by rewriting `objects_to_create` bindings (not in the freeze); override is `Fixture isolation: shared|exclusive` (not a capability token — QPO's `fixtureCompatibilityContract.mjs` would flag it); alias `<base>__x<NN>` per (scenario, surface) instead of `<alias>__<unit-short-id>` per unit; groups become one per iteration-bound (surface, mode, clone) triple (5 on the 9446 shape), promoting 3 formerly-conditional consumption checks to required canaries.
- Stage 2 has five work items (S2.1–S2.5), not four; plan index renumbered (S3.1 is now item 11).
- F8 re-characterised: the 44cca384 fragment fixture value was on the line after `**Fixture:**`, not blank — a serializer follow-up outside Stage 2; S2.5 only pins the clone alias on the line.
- `SHARED_MUTATION_THRESHOLD` stays 3 (plan line 128); after minting it can fire only for forced-shared mutators.

## Awaiting human confirmation

- none (OD-1/OD-2 approved; OD-3 clone sole-mutator bases and OD-4 orphan clones accumulate in `Shared Reports/<KEY>` carry adopted recommendations — override in the fresh session if disagreed).

## Transition repair

- none

## Gotchas & landmines

- Next PR target remains `fix/qbt-object-manifest-continuation`, never `main`. Branch `…-s2` is not pushed yet.
- Do NOT edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`; R3 is proven by feeding the rewritten aggregate through the existing `buildManifest`, and `manifestSchemaCompat.test.mjs`'s pinned hash must stay green untouched.
- `updateObjectsManifestLocked` requires the caller to hold `withCommitLock`; use `updateObjectsManifest` (mirrors `applyDecisionsOnce`). Both throw `OBJECTS_MIGRATION_REQUIRED` on a legacy `objects_to_create.json` → skip with `CLONE_APPLY_SKIPPED_LEGACY_LAYOUT`.
- `applyDecisionsOnce` is a no-op when `test_objects_decisions.json` is absent (the default path); clone routing must run in the always-run `resolveCloneRoutesOnce` (CI-3).
- `applyTestObjectDecisions` lives in `testObjectDecisionsApply.mjs`; `impliedDecisionOf` must return `clone_from_inventory` for `source: 'clone'`; `decisionStamp` silently returns null for unknown tokens.
- Stage 5 already orders entries via `depends_on` (`objectDispatchPlan.mjs` `DEPENDENCY_UNMET`); clone entries carry `depends_on: [base]`.
- Bindings use `source_scenario_id` (not `scenario_id`); one acceptance binding has `surface: 'Library-Dashboard'`.
- Stage test plan in `testObjectManifestStage.test.mjs` has one mutator → expect 1 clone there; the 33-count lives in the pure tests.
- `testObjectManifest.test.mjs:170` pins the four S1 decision tokens and SKILL.md:402 lists them — both must gain `clone_from_inventory`; SKILL.md budget 614/620.
- Vitest 4 RED texts: missing named export → `TypeError: X is not a function`; missing module → `Cannot find module '<abs path>' imported from <abs test path>`.
- Source enum becomes `seed | audit_inferred | derived_from_plan | inventory | operator | clone`.
- Stage 2.7 still never writes `test_objects_decisions.json`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation-s2 && node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s2-work-items.json --root .
```

Then implement S2.1 per the packet (RED test first), on this branch.

## Fresh-session prompt (paste verbatim)

> Stage 2 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is planned and
> approved but not implemented. Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`,
> `docs/plans/qbt-object-manifest-continuation/s2-work-items.json` (rev 2) and
> `docs/plans/qbt-object-manifest-continuation/s2-readiness-review.md`. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`, branch
> `fix/qbt-object-manifest-continuation-s2` (local, not pushed). Implement S2.1 → S2.5 in
> dependency order with TDD, one implementer per work item, without editing
> `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs` or
> `scheduler.mjs`. PR target is `fix/qbt-object-manifest-continuation`, never `main`. Do not touch
> other worktrees or `output/qa-browser-test/BCIN-9446/**`.
