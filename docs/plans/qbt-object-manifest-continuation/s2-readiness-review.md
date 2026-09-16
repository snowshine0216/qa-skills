# Stage 2 readiness review — exclusive fixtures for mutating units

Packet: `s2-work-items.json` (revision 1 reviewed 2026-09-16; revision 2 incorporates every
disposition below). Checker: `check-readiness.mjs` on rev 2 reports **0 structural issues** and
**0 open material decisions** — OD-1 and OD-2 were approved by the operator on 2026-09-16 (recommendations adopted).
The cold implementer review was produced by an independent subagent given only the packet, the
plan and the source checkout at `eb891f2a4` (S1 merged); the cross-stage review and OR-1 were
produced by the orchestrator against the same checkout.

## Material decisions (approved by operator 2026-09-16)

| Id | Item | Question | Recommendation |
|---|---|---|---|
| OD-1 | S2.2 | Mint clones at Stage 2.7 by rewriting `objects_to_create` bindings, or inside the freeze as the plan's S2.2 text says? | **Stage 2.7.** The manifest that 4.5 approves must show the clone rows; the freeze runs after approval. Minting at 2.7 needs zero edits to `manifestBuilder`/`fixtureGroups`, so A3 holds by construction. Accepted consequence: groups are per clone-bound (surface, mode, clone) triple — 5 instead of 2 on the 9446 shape — and the 3 `RPT_NormalObjectPrompt` consumption checks that were conditional become required canaries of their own groups. |
| OD-2 | S2.1 | Override via plan-level `Fixture isolation: shared\|exclusive` declaration, or the plan's `Requires fixture capabilities: isolated-clone` token? | **Declaration.** QPO's `fixtureCompatibilityContract.mjs:69-89` flags any Requires token no fixture Provides, and QPO grammar is out of scope. |

Non-material, recommendation adopted unless overridden: OD-3 (clone a base whose only binder is a
single mutating scenario — yes, keeps every `reuse_inventory` base pristine; 1 of the 33 clones),
OD-4 (clone objects accumulate in `Shared Reports/<KEY>` across runs — inert because inventory reuse
skips `source: 'clone'`; cleanup is Stage 4 / inventory follow-up).

## Cold implementer review (CI)

| Id | Items | Finding | Materiality | Disposition in rev 2 |
|---|---|---|---|---|
| CI-1 | S2.2/S2.3/S2.4 | Dependency cycle: S2.3 imported `buildCloneCreationSteps` from the S2.4 module `cloneRecipe.mjs` while S2.4 depended on S2.3 | blocker | `buildCloneCreationSteps` + `REQUIRED_CLONE_COMPONENTS` moved to new S2.2 module `cloneSteps.mjs`; `applyExclusiveClones` receives `buildCreationSteps({ alias, base, sourceObjectId, folderPath })`; S2.4 keeps `resolveCloneRoute` / `cloneIdentityFromResult` / `cloneSection`; edges S2.3→[S2.2], S2.4→[S2.2, S2.3] |
| CI-2 | S2.1 | Fixture regeneration needed out-of-repo plan text and a session-only projection script; README names `qa_plan_final.md` | blocker | `sharedContracts.fixtureInputs`: orchestrator commits `qa_plan_input.sanitized.md` (single `tec-l-1183620` → `library.example.test`; rg over the plan confirms it is the only host string), implementer writes `regenerate.mjs` with the projection + sanitization assertion; README corrected to `qa_plan_input.md` |
| CI-3 | S2.4 | Clone-route resolution lived only in `applyTestObjectDecisions`, which never runs when no decisions file exists (default path) — R4 unreachable | blocker | Always-run `resolveCloneRoutesOnce` in `objectCreationStage.runStartedObjectCreation` right after `applyDecisionsOnce`; pure `resolveCloneRoutes` idempotent; `objectCreationStage.mjs` added to S2.4 owner/greenChange |
| CI-4 | S2.3 | Evidence said `SHARED_MUTABLE_FIXTURE` fires at >1; code is `> SHARED_MUTATION_THRESHOLD = 3` (`testObjectManifest.mjs:22,49`), plan line 128 says >3 | important | Threshold **3 kept**; evidence corrected; forced-shared test uses four declared-shared mutators |
| CI-5 | S2.2 | "rewrites 85 bindings" — 85 is checks; bindings are 65 (36 iteration + 29 acceptance) | important | Counts corrected everywhere; 85 kept only for checks in the freeze test |
| CI-6 | S2.2 | "every binding has surface null" false (scenario-63 → `DSH_DossierShortcut`, `Library-Dashboard`) | important | Evidence corrected; unit test added for surface-null + surface-scoped bindings on different bases → plain `__xNN` |
| CI-7 | S2.3 | `updateObjectsManifestLocked` requires the caller to hold `withCommitLock`; `changes` capture unspecified | important | `updateObjectsManifest` wrapper; compute `{ plan, changes }` on the read aggregate, re-apply inside the transform (mirrors `applyDecisionsOnce`) |
| CI-8 | S2.3 | Handler would throw `OBJECTS_MIGRATION_REQUIRED` on a legacy `objects_to_create.json` | important | Skip clone application with warning `CLONE_APPLY_SKIPPED_LEGACY_LAYOUT`; manifest built over the unmodified aggregate; stage test case added |
| CI-9 | S2.3 | Event stage name / idempotency key wrong | important | `{ kind:'exclusive_clones_minted', stage:'test_objects_manifest', attempt:1, id:<objects_sha256>, minted, rewritten_bindings, timestamp }` via `appendEvent` |
| CI-10 | S2.3 | Stage test's synthetic plan has one mutator, so "33 on disk" is unreachable; re-run returns early on terminal status | important | Stage test asserts exactly 1 clone (`RPT_NormalObjectPrompt__x36`); idempotency case resets `stages.test_objects_manifest` to pending; 33-count stays in pure tests |
| CI-11 | S2.4 | `applyTestObjectDecisions` lives in `testObjectDecisionsApply.mjs`; `decisionStamp` silently returns null for unknown tokens; `stampCreateNew` needs reuse markers; `operator_provided` would flip `source` to `'operator'` | important | Module added to pathIndex/greenChange; `applyCloneDecision` branch before `decisionStamp`; `operator_provided` on a clone keeps `source:'clone'`, sets `clone_route:'operator_provided'`, `decision_source:'operator'` |
| CI-12 | S2.4 | Single-pass `applyEntries` — a clone cannot read its base's stamped oid | important | Base rows first, clone rows in a second pass (both in `applyTestObjectDecisions` and `resolveCloneRoutes`) |
| CI-13 | S2.4 | "fail closed on missing `object_id` component" was false — `deriveObjectStatus` derives from components present | important | New pure `cloneCompleteness({ entry, result })` → `partial` + `CLONE_COMPONENT_MISSING`, merged in `mirrorObjectStatus`'s transform; test named |
| CI-14 | S2.1 | "never reaches steps[]" vs leading-run-only detection; conflict throw site unknown to scenario id | important | `parseSteps` drops level-3 `FIXTURE_ISOLATION_RE` lines and `parseQaPlan` folds them like `strayRequires`; conflict thrown at the scenario push where the id is known |
| CI-15 | S2.1 | `parseQaPlan` becomes throwing; callers unlisted | important | Callers enumerated (readPlanScenarios, testPlanBuilder, manifestGuardSeams, planner seeding); Stage 2.7 is the first parser so it fails closed and later stages never see a conflicting plan |
| CI-16 | all | RED failure texts: missing named export fails as `TypeError: … is not a function`; missing module text carries absolute paths | minor | All `expected` strings corrected |
| CI-17 | S2.1 | Classifier sentence placement | minor | Appended to `BINDING_RULE` (shared by both prompts) |
| CI-18 | S2.1 | Line references off | minor | Corrected |
| CI-19 | S2.2 | `iteration_fixture_bindings` is a chunked collection, not metadata | minor | Corrected |
| CI-20 | S2.2 | Idempotency needs "clone entries are never bases"; `changes.reused` typed inconsistently | minor | Rule added to `sharedContracts.bindingRewrite`; `reused` is an alias array |
| CI-21 | S2.2 | Clone entry lacked `physical_base` / `aliases` (alias-collapse key) | minor | `physical_base: <alias>`, `aliases: []` added to the clone entry contract |
| CI-22 | S2.3 | Existing pins unnamed (`testObjectManifest.test.mjs:170`, SKILL.md:402) | minor | Both named in evidence and expectedBehavior |
| CI-23 | S2.3 | Row-kind vocabulary/rendering inconsistent; `isolation_source '—'`; base `access` flip unstated | minor | `KNOWN_KINDS` gains `clone`; validation keyed on `manifest.rows[alias].kind`; `isolation_source` null for base rows; base rows re-derive `access` (SqlView / NotInUserLibrary flip to `read`) |
| CI-24 | S2.3 | Non-literal verification command | minor | `node …/bcin9446-shared-fixture/render-manifest.mjs > docs/handoffs/evidence/qbt-object-manifest/s2/test_objects_manifest.md` |
| CI-25 | S2.4 | Inventory guard site unnamed; real exposure is the classifier seed block | minor | `reuseEntry` + `reconcileInventoryReuseManifest` filter named; seed-block exposure covered by S2.1's `BINDING_RULE` sentence |
| CI-26 | S2.4 | Components at commit are wrapper-shaped; `objectCreatorBuilder.mjs` is 362 lines | minor | `cloneIdentityFromResult` unwraps `c.verification ?? c`; `cloneSection` lives in `cloneRecipe.mjs` |
| CI-27 | S2.5 | `parseTestProgress` path wrong; case is not RED | minor | Path corrected to `progress-tracking/`; case labelled a characterization pin |
| CI-28 | S2.2 | Groups key on iteration bindings only | minor | Wording: one group per *iteration-bound* (surface, mode, clone) triple |

## Orchestrator finding (OR)

| Id | Items | Finding | Disposition in rev 2 |
|---|---|---|---|
| OR-1 | S2.2/S2.4 | Rev 1 claimed Stage 5 has no inter-entry ordering; `objectDispatchPlan.mjs:4-40` gates on `depends_on` (`DEPENDENCY_UNMET` until the dependency is in `createdIds`, which includes inventory-reused bases), and the stage re-plans on every re-entry | Clone entries carry `depends_on: [base.name]`; route is always Save As (by oid when known, else by exact name in the base folder); the "independent" route is only an operator `create_new` on a clone row |

## Cross-stage contract review (XS)

| Id | Scope | Finding | Materiality | Disposition |
|---|---|---|---|---|
| XS-1 | plan ⇄ packet | Plan Stage 2 section, index items 6–9 and the "Exclusivity default" decision row contradicted the packet (freeze-time minting, `__<unit-short-id>`, per-row override, `accessMode.mjs` "new") | material | Plan Stage 2 section, index (S2.1–S2.5, items renumbered) and decision rows rewritten with a "pending OD-1/OD-2" banner; final wording after the operator decides |
| XS-2 | plan Assumptions | "honours the token if present" vs packet ignoring `isolated-clone` | material | Assumption rewritten: token not honoured (QPO contract), declaration instead (OD-2) |
| XS-3 | plan line 128 ⇄ S2.3 | Diversity threshold >3 vs rev 1's >1 | material | Threshold 3 kept (CI-4) |
| XS-4 | S1 `sharedContracts.decisions` | `KNOWN_DECISIONS` extension without schema bump is what S1 promised; gate already imports the array | non-material | Pin at `testObjectManifest.test.mjs:170` named for update |
| XS-5 | S1 `decisionInput` precedence | Defaults are never written, so decision-time clone routing would never run | material | Resolved by CI-3 (always-run `resolveCloneRoutesOnce`) |
| XS-6 | Stage 3 / Stage 5 | `clone_of` supports S5.2 `resolveUses`; idempotent minting supports S3 delta provisioning; digest changes re-open the 4.5 objects gate on every `--continue` with new mutators | non-material | Stated in S2.3 `compatibility` |
| XS-7 | S1 `source` enum | Sixth value `clone`; `impliedDecisionOf` returned `create_new` for clones | non-material | Template enum extended; `impliedDecisionOf` returns `clone_from_inventory` for `source:'clone'` |

## Verdict

Rev 2 is implementation-ready: OD-1 and OD-2 approved 2026-09-16, checker `ready: true`. No blocker remains; every RED test runs from a fresh clone given the
committed sanitized plan text and `regenerate.mjs`. Manifest-builder, fixture-group, freeze and
scheduler code stay untouched by design.
