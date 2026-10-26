# Plan: qa-browser-test — reviewable test-object manifest, exclusive fixtures, same-run continuation

Historical plan update: the `tools/cdt-recovery` gate referenced below belonged
to the now-retired Customer Defect Trends recovery workstream and has been
removed. QBT's own staged closure requirements and historical completion records
remain separate; no portable replacement QBT gate is supplied here. See
[`../retirements/customer-defect-trends.md`](../retirements/customer-defect-trends.md).

**Status:** APPROVED by operator on 2026-09-16 (user message: "approve others"), with **F7
descoped** — the operator accepts the plaintext password in the local-network test-environment
artifacts and wants no secret-guard work. Stages 1–5 proceed. Per-stage `implementation-plan/v1`
packets and readiness reviews live under `docs/plans/qbt-object-manifest-continuation/`.

**Progress (2026-09-16):** Stage 1 closed (PR #877, merge `1de8eeaa8`). Stage 2 closed (PR #879,
merge `6a7e3b61f`). Stage 3 closed (PR #882, merge `18e36514a`). Stage 4 S4.1–S4.2 implemented on
`fix/qbt-object-manifest-continuation-s4` (packet rev 3; operator confirmed OD-S4-3 / OD-S4-6);
plan-text amendments applied at implementation. Awaiting PR into
`fix/qbt-object-manifest-continuation`. Stage 5 is next.

**Source:** full review of `output/qa-browser-test/BCIN-9446/` (primary checkout) on 2026-09-16.
Sibling plan `docs/plans/2026-09-11-qbt-9446-followups.md` (cost snapshot, producer identity,
wait reasons, fingerprint-gated plan reuse) is **not** duplicated here; cross-references are explicit.

Parent stays orchestrator. Each stage is one `implementer` slice (TDD). Modules < 200 lines,
functions < 50, pure builders separated from I/O, new code under `scripts/lib/<domain>/` with tests
mirrored in `scripts/test/<domain>/` (`docs/agents/skill-layout.md`).

---

## What was reviewed

| Dir under `BCIN-9446/` | What it is | Outcome |
|---|---|---|
| `invalidated-review-20260910T004319Z-395414fb/` | Operator asked "give me the test objects manifest for me to review". No such stage exists; orchestrator improvised `review/test_objects_manifest.md` + `inventory_reuse_manifest`. Operator revised fixtures → run invalidated → **moved by hand** (`MOVED.md`, `RESUME.md`). | Invalidation #1 |
| `runs/strategy-test/` (= `20260910T023603Z-b2889212`, **renamed by hand**) | Scenarios 01–33. 22 pass / 2 fail / 36 blocked / 102 out_of_scope. Invalidated by the Save As fixture change; renamed so nobody would `--resume` it. | Invalidation #2 |
| `runs/20260910T104540Z-3bf060bd/` | Scenarios 01–33 rerun ("Edit with current selections" family). Stage 5 `inventory_reuse_skipped` (`operator_skip`, 0 selected / 30 rejected). 53 pass / 7 fail. Selected units: **87 checks over 17 distinct fixtures** (`RPT_FlatGrid`, `RPT_Subtotaled`, `RPT_WithPageBy`, `RPT_NestedPrompt`, …). | Good diversity |
| `runs/20260914T013659Z-44cca384/` | Operator: "finish the rest test cases. re-use the rundir 3bf060bd". `--resume` cannot change the frozen scope, so a **new run** was minted. Scenarios 34–53 (35 units). 17 pass / 13 fail / 5 blocked / **127 out_of_scope**. Selected units: 78 checks, **55 bound to the single `RPT_NormalObjectPrompt`, 23 of them Save actions**; of the 17 stage-1 fixtures only 3 reappear (`RPT_NormalObjectPrompt`, `RPT_TemplatePrompt`, `RPT_Static`) — the 14 structural/prompt variants (`RPT_FlatGrid`, `RPT_Subtotaled`, `RPT_WithPageBy`, `RPT_NestedPrompt`, …) are never saved. `final_report.md` = 480 KB / 2 675 lines. | Problem #2 |
| `runs/20260914T121556Z-409eed87/` | Operator hand-wrote a delta plan generator (`output/qa-plan-orchestrator/BCIN-9446/delta-save-commit-20260914/generate.mjs`) that mints **one exclusive clone per mutating arm** (`RPT_S36_AddRF`, `RPT_S40_Theme_Src`, …). 58 units, 29 fixture groups, 38 objects created (`identity_source: object_result`). 33 pass / 25 fail / 0 blocked / 0 out_of_scope. Reports readable. | The workaround that proves the fix |

### Findings

- **F1 — The manifest the operator asked for does not exist as a pipeline artifact.** Stage 2 writes
  `objects_to_create` (machine-shaped, sharded per ADR 0027). Stage 4.5 approval shows the spawn
  manifest, not an object-by-object *reuse / clone / create* decision table. Inventory reuse decisions
  (`inventoryReuseDecision.mjs` → `inventory_reuse_manifest.json`) are computed **at Stage 5, after
  approval**. The hand-made `review/test_objects_manifest.md` (alias → inventory candidates →
  decision `clone_adapt | reuse_operator_confirmed | unresolved`) is exactly the missing artifact.
- **F2 — Fixture bindings have no mutation or exclusivity semantics.** `iteration_fixture_bindings[]`
  / `acceptance_fixture_bindings[]` bind `(scenario, dimension, value) → fixture_name`; the classifier
  prompt says "one `fixture_name` may appear in many bindings" (`depClassifierBuilder.mjs:190`).
  `coverage_execution_manifest.json` (`checks[].fixture_name`, `fixture_groups[]`) has no field that
  says "this check mutates its fixture" or "this unit needs an exclusive copy". 44cca384 therefore
  scheduled 23 Save/Save As checks against one shared object across 5 lanes; its
  `reverification_report.md` attributes the failures to "Shared Save As copy contention",
  "leftover-instance consumption oracles", and "fixture prompt gaps".
- **F3 — Scope is frozen per run dir, so "finish the rest" cannot reuse a run.**
  `resolveFrozenScenarioExpression` (`executionScope.mjs:26-37`) throws on a different `--scenario`
  selector. The only path to scenarios 34–53 was a new run → separate reports, a separate object set,
  no campaign-level rollup. `--reuse-plan-from` (09-11 plan Stage 4) copies the plan but still mints a
  new run and does not carry Stage 5 objects.
- **F4 — Reports render the whole frozen universe.** `projectScenariosToScope`
  (`executionScope.mjs:136-150`) stamps every excluded unit `out_of_scope` / `EXECUTION_SCOPE_EXCLUDED`;
  `synthesizeMissingResults` (`finalReportScenarios.mjs:60-120`) fabricates a placeholder result for
  each; the renderer emits all of them. 127 of 162 units in 44cca384's final report are that
  boilerplate. Matrix rows show `display_id` placeholders, not scenario titles.
- **F5 — "Object under test: none resolved" whenever objects come from inventory.** `resolveUses`
  (`reproReportBuilder.mjs:70-85`) resolves test_progress `**Uses:**` tokens against
  `objects_to_create.strategy_objects`. No 9446 shard carries `**Uses:**` at all, and
  inventory-reused objects are never `strategy_objects` with a result — so 3bf060bd and 44cca384 have
  `uses: []` on every scenario. 409eed87 resolves only because Stage 5 created every object.
- **F6 — No first-class run invalidation.** Both invalidations were `mv` operations. There is no verb,
  no marker in `run.json`, and `show-status` does not know the difference. The 09-11 plan's Stage 4
  ("invalidated runs are ineligible for reuse") depends on a marker that does not exist.
- **F7 — (observation only; descoped by operator 2026-09-16).** The builder output
  (`409eed87/reverification_report.md.pre-plan`) says "Sidecar `uses` was empty, so the dossiers below
  originally said 'none resolved'"; the operator hand-added the "Test objects (all scenarios)" table
  and that edit also wrote the lab password into `reverification_report.md` / `reverification_data.json`.
  `output/` is gitignored. Operator decision: test environment on a local network, no fix. The part
  that *is* in scope is the cause — the builder must emit the objects table natively (F5, Stage 5).
- **F8 — Plan reuse silently degraded fixture data.** 44cca384 reused 3bf060bd's plan; its
  `coverage_execution_manifest.json` still binds fixtures correctly, but every one of its 162
  `test_progress` unit fragments renders `**Fixture:**` **blank** (3bf060bd renders
  `**Fixture:** RPT_NormalObjectPrompt` ×73 etc.). The fragment writer and the manifest disagree;
  reviewers and executors read the fragment.

---

## Context (required)

### Where the two operator problems live in code

| Operator problem | Root cause | Owner today |
|---|---|---|
| 1. "A human-reviewable test object manifest is a must-have before the test run" | F1 (manifest missing; reuse decided after approval) | `scripts/lib/object-provisioning/{depClassifierBuilder,inventoryReuseDecision,inventoryReuseManifest,classifierPromotion}.mjs`, `scripts/lib/pipeline/userPlanApprovalStage.mjs`, `scripts/lib/pipeline/v3ApprovalStage.mjs` |
| 2a. "resume for save/save-as created a new run dir" | F3 (frozen scope) + F6 (no invalidate verb) | `scripts/lib/scenario-execution/executionScope.mjs`, `scripts/lib/pipeline/{stageDispatch,executionStage}.mjs`, `scripts/lib/run-context/workflowState.mjs`, `reference/cli-flags.md` |
| 2b. "final / reverification report non-readable, almost useless" | F4 + F5 | `scripts/lib/run-reporting/{finalReportScenarios,finalReportBuilder,reproReportBuilder}.mjs` |
| 2c. "test object is not diversified and doesn't cover the objects from the first stage" | F2 (no exclusivity) + F3 (no carry-over) + F8 (fixture line dropped) | `depClassifierBuilder.mjs`, `scripts/lib/coverage-contract/*` (manifest freeze, `fixture_groups`), `scripts/lib/test-plan/{progressScaffold,shardContext}.mjs`, `scripts/lib/object-provisioning/objectsLayout.mjs` |

### Evidence the fix shape is right

409eed87 is the control: same plan family, same environment, same accounts; the only structural
change was one exclusive clone per mutating unit (29 fixture groups for 58 units, all Stage 5
created and live-verified). Blocked went 5 → 0, out_of_scope 127 → 0, and the reverification report
became a per-object table the operator could act on. The plan below makes that shape the default
instead of a hand-written generator.

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the test-object manifest is produced | New **Stage 2.7 — Test Object Manifest** right after dependency classification: run inventory matching there, write `test_objects_manifest.{json,md}`. Stage 4.5 becomes one approval pause over plan **and** objects. `--objects-manifest-only` stops after 2.7. | Render it inside Stage 4.5 from Stage 5's late reuse decision | Medium — 4.5 would need Stage 5 logic; `--objects-manifest-only` would not exist |
| How the operator edits decisions | The `.md` is the human view; operator edits the `decision` column (or passes `--object-decisions <json>`). A parse step writes `test_objects_decisions.json`; the JSON is what Stage 5 obeys. `unresolved` rows fail closed at 4.5. | Free-text amendment recorded in `run.json` only | Low |
| Exclusivity default | Any binding whose check action/oracle is **mutating** (Save, Save As, overwrite, rename, delete, subscribe, "stays saved", "reopen shows") defaults to `access: mutate`, `isolation: exclusive`; freeze mints one clone alias per bound unit (`<alias>__<unit-short-id>`), one `fixture_group` per clone. Read-only bindings stay `shared`. Operator may override per row in the manifest. **Revised S2 rev 2 (OD-1/OD-2 approved 2026-09-16):** minted at Stage 2.7 by rewriting bindings, one clone per (scenario, surface) named `<alias>__x<NN>`, override via plan `Fixture isolation: shared\|exclusive`. | Exclusive only when the plan declares a capability token | High — the 44cca384 shape recurs on every plan that does not carry the token |
| Clone provenance | `objects_to_create` clone entries carry `source: 'clone'`, `clone_of: <alias>`, `source_object_id`; Stage 5 executes the Save As recipe (`save-as-20260910/RECIPE.md` mechanics) in the browser and live-verifies title + oid (component readiness already exists). **S2 rev 1:** clone rows default `clone_from_inventory` (Save As from the base; by oid when known, else by name in the base folder) with `depends_on: [base]` so the existing dispatch gate orders base-before-clone; operator `create_new` on a clone row means independent creation from the base recipe; the verified `object_id` component is folded onto the entry. | REST clone | Low — provisioning verb is pluggable behind the entry |
| Continuation verb | `--continue <KEY> --scenario <expr>` appends a **scope segment** to `execution_scope.json` (`segments[]`), keeps existing results, re-opens the manifest gate for the delta only, re-provisions only new clones, regenerates reports over the union. **OD-1:** Stage 2.7 stamps clones owned by out-of-scope scenarios `out_of_scope` / `EXECUTION_SCOPE_DEFERRED`; Stage 5 provisions only the frozen scope's clones; `--continue` un-defers the delta. **OD-2:** `run.finalized_at` is null while a continuation is live (prior stamp in `continuations[k].superseded_finalized_at`). **OD-5:** a fresh strategy-test run per segment under `strategy-test/segment-<kk>/`. `--resume` keeps today's meaning (interrupted run, same scope). Bare `--scenario` conflict still fails closed. | Loosen `--resume` to accept a new selector | Medium — `--resume` semantics are relied on by the reopen-on-resume logic (`cli-flags.md:209`) |
| Continuation preconditions | `plan_sha256` and the `envs` block of `env_build_identity` (project/headless excluded) unchanged; source run not invalidated. A continuation binds a fresh strategy-test run per segment (OD-5). Anything else refuses with a named reason and points to `--reuse-plan-from`. | Allow plan drift inside a run | High — frozen check ids would no longer match the plan |
| Invalidate verb | `--invalidate <KEY> --reason-file <path>` writes `run.json.invalidated {at, reason, sha256}` + `INVALIDATED.md`, task `status: invalidated`. Dirs stay in place. `--check` is a read-only pre-flight used by `run.sh` before `--repro-report`'s delete and the `--resume` writes (OD-S4-6). Hand-renamed runs are recognised only with positive binding evidence (OD-S4-3). `finalized_at` + finalize provenance are stamped on unfinalized runs (OD-S4-1). Legacy hand-moved dirs (`invalidated-*/`, `MOVED.md`, and minted runs renamed under `runs/`) are recognised read-only; migrated `legacy-*` runs stay active. `--resume`, `--continue`, `--reuse-plan-from` refuse invalidated sources. | Keep relocating dirs | Low |
| Out-of-scope rendering | Final report renders selected units in full; excluded units collapse to one line per scenario family with a count and a pointer to `execution_scope.json`. Tallies keep `out_of_scope` counts. | Drop excluded units from the report entirely | Low |
| `uses` resolution | Resolve from manifest bindings (`checks[].fixture_name` → `test_objects_manifest` row) first, then legacy `**Uses:**` tokens. Inventory-reused and cloned objects both resolve. **S5 OD-S5-2 (operator, 2026-09-17):** the Open URL is resolved at report time from the env inventory store (oid substitution for clones, `—` when unknown; no project GUID is invented), and the reverification sidecar does **not** redact `open_url` — lab-host URLs render as the same live link in `reverification_report.md` and `final_report.md`; all other sidecar redaction is unchanged. | Keep `**Uses:**` only | Medium — reverification "Test objects" table stays empty on reuse runs |
| Campaign rollup | `output/qa-browser-test/<KEY>/campaign_report.md` across runs and segments: latest status per scenario, provenance (run/segment), fixture used, invalidated runs listed separately. | Per-run reports only | Low |

## Assumptions & open questions (required)

- The `Requires fixture capabilities: … isolated-clone` line the operator's generator emits is **not**
  a QPO grammar token (grep of `skills/qa-plan-orchestrator/scripts/lib` finds no `isolated-clone`).
  This plan derives exclusivity inside QBT from check semantics. **S2 rev 1:** the token is *not*
  honoured — QPO's `fixtureCompatibilityContract.mjs` flags any Requires token no fixture Provides —
  so the override is a QBT-side `Fixture isolation: shared|exclusive` scenario declaration (OD-2).
  Adding either to QPO grammar is a follow-up for the QPO map, not this plan.
- Inventory queries at Stage 2.7 use the existing `strategy-object-inventory` `query` verb (pure read
  API). No new inventory schema.
- 9446 live runs stay historical evidence. Proof is unit/integration tests plus sanitized fixtures
  derived from 44cca384's manifest (host/user redacted) under
  `skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/`.
- v2-shaped runs (9446) and v3 `enforce` both need the manifest and the exclusivity fields.
  `buildManifestLegacy` bytes must not change (same constraint as the 09-11 plan).
- **Resolved 2026-09-16 (operator approval of the chosen defaults):** the *consumption* sibling of a
  mutating arm shares the arm's exclusive clone (409eed87 shape: authoring and consumption of
  `RPT_S36_AddRF` used one oid); `requires_artifact` already serialises them. Diversity warning fires
  when one *shared* fixture is bound to > 3 mutating units.
- S1.1 named `source.objects_sha256` as a Stage 3 delta-detection consumer; S3 detects the delta via
  `rows[].scope` previous-vs-current. `objects_sha256` remains a source digest only (XS-18).

## Out of scope (required)

- Everything in `docs/plans/2026-09-11-qbt-9446-followups.md` (cost snapshot, producer identity,
  wait reasons, fingerprint-gated plan reuse). Stage 4 here supplies the invalidation marker that
  plan's Stage 4 assumes; nothing else overlaps.
- QPO plan grammar changes; re-running any 9446 scenario live; provisioning `tec-l-1183620`.
- Changing `requires_artifact`, lane count, or the reopen-on-resume policy.
- Rewriting historical 9446 reports.
- Secret guard / redaction of the 409eed87 artifacts (F7 — operator descoped).
- Token/cost claims.

---

## Numbered work items (required)

Index; the per-stage `implementation-plan/v1` packet (RED test names, contracts, rollback) is written
under `docs/plans/qbt-object-manifest-continuation/s<N>-work-items.json` when that stage is dispatched.

1. **S1.1 — pure `buildTestObjectManifest` + `deriveAccessMode`** from `objects_to_create`
   aggregate + `inventory_reuse_manifest` candidates + scenarios → rows `{ alias, kind, object_type,
   access, isolation, bound_units[], mutating_scenario_count, candidates[], current, target,
   evidence_status, decision }`, `testObjectManifestDigest`, `KNOWN_DECISIONS` — requirements: F1
2. **S1.2 — `renderTestObjectManifestMd` / `parseTestObjectDecisions` /
   `decisionsDifferFromDefaults`** (md ↔ decisions json, round-trip stable) — F1
3. **S1.3 — Stage 2.7 `test_objects_manifest` wiring + `--objects-manifest-only`**; SKILL.md 2.7 row
   and `test_objects_decision` protocol (Cost Tracking relocated to `reference/`); legend, trace,
   declared I/O; stage skips when a downstream stage already started — F1
4. **S1.4 — Stage 4.5 decisions gate**: `evaluateDecisionsGate` (pure) + `runTestObjectDecisionsGate`
   before both approval arms; `.md` edits parsed and persisted; `TEST_OBJECTS_UNRESOLVED` /
   `TEST_OBJECTS_DECISIONS_STALE` spawn manifest; never re-gates a completed approval — F1
5. **S1.5 — Stage 5 obeys `test_objects_decisions.json` once per digest**: `applyTestObjectDecisions`
   (pure; `create_new` clears every reuse marker and rewrites `creation_steps`), event-keyed
   idempotency, `source: 'operator'` — F1
6. **S2.1 — isolation derivation + plan declaration**: `deriveIsolation` beside the existing
   `deriveAccessMode` (accessMode.mjs shipped in S1), `Fixture isolation: shared|exclusive` leading
   declaration in `parseQaPlan`, classifier prompt sentence, bcin9446 fixture regenerated with
   `matrix` — F2 *(S2 packet rev 1; supersedes "binding contract gains access/isolation", see OD-2)*
7. **S2.2 — Stage 2.7 mints exclusive clones** (pure `planExclusiveClones` / `applyExclusiveClones`):
   rewrites `*_fixture_bindings[].fixture_name` to `<base>__x<NN>` per (scenario, surface) owner and
   appends `objects_to_create` clone entries with `clone_of`; the freeze consumes them with **zero
   change** to `manifestBuilder`/`fixtureGroups`, so legacy bytes are unchanged by construction — F2
   *(supersedes "freeze mints", see OD-1)*
8. **S2.3 — Stage 2.7 wiring + manifest clone rows, `clone_from_inventory` decision, "Fixture
   diversity" section**, `reference/fixture-isolation.md` — F2
9. **S2.4 — Stage 5 clone recipe** (browser Save As into the base's folder, title = alias, live-verify
   `title` + `object_id` components; verified oid folded onto `entry.object_id`) — F2
10. **S2.5 — fragment `**Fixture:**` line carries the clone alias** (F8 re-characterised: the 44cca384
    value was on the next line, not blank — a serializer follow-up, not a renderer defect) + E1
    before/after evidence — F2, F8
11. **S3.1 — `execution_scope.json` `segments[]`** + `resolveScopeContinuation` (pure) — F3
12. **S3.2 — scope-deferred clone provisioning** at Stages 2.7 / 4.5 / 5 (`out_of_scope` /
    `EXECUTION_SCOPE_DEFERRED`, clones only) — F3
13. **S3.3 — `--continue` verb** (`LAZY_VERBS`, `lib/continuation/*`, identity, refusals, archive,
    OD-5/OD-2) — F3
14. **S3.4 — union execution + reports + E2E** — F3
15. **S4.1 — `--invalidate` verb + `run.json.invalidated`** + legacy-dir recognition +
    `show-status` listing — F6
16. **S4.2 — extend `sourceIsInvalidated`** to the object marker + `task.status === 'invalidated'`
    so `--resume` / `--continue` / `--reuse-plan-from` refuse invalidated sources — F6
17. **S5.1 — scope-filtered final report**: collapse excluded units; real titles in matrix rows — F4
18. **S5.2 — native "Test objects" table** in final + reverification reports; `resolveUses` via
    manifest bindings — F5
19. **S5.3 — `campaign_report.md` rollup** across runs/segments — F3, F4

## Planning readiness reviews (required)

### Cold implementer review

Per stage, recorded in `docs/plans/qbt-object-manifest-continuation/s<N>-readiness-review.md`
(Stage 1: see that file). Produced by an independent subagent given only the packet and source.

### Cross-stage contract review

Per stage, same file. Contracts that must reconcile across stages:
`test_objects_manifest.json` row shape (S1.1) ⇄ `objects_to_create` clone entry (S2.2) ⇄ Stage 5
consumer (S1.4, S2.3) ⇄ `resolveUses` (S5.2); `execution_scope.json` `segments[]` (S3.1) ⇄
`projectScenariosToScope` (S5.1) ⇄ campaign rollup (S5.3); `run.json.invalidated` (S4.1) ⇄ 09-11 plan
Stage 4 `source_invalidated`; `sourceIsInvalidated` (S4.2) ⇄ `continuationPreconditions` (S3.3);
`segments[].added_scenario_ids` (S3.1) ⇄ campaign rollup (S5.3); `rows[].scope` (S3.2) ⇄ Test
objects table (S5.2). S1.1 named `source.objects_sha256` as a Stage 3 delta-detection consumer; S3
detects the delta via `rows[].scope` previous-vs-current (XS-18).

## Stage closure gate hook (required for staged work)

At plan time, this workstream was not under the `tools/cdt-recovery` `cdt-stage-contract/v1` entry;
that tooling belonged to the customer-defect-trends recovery workstream and has since been retired
and removed. Stage closure used `/stage-done` against each stage's automated and eyeball tables
below; the readiness checker
(`node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs <packet> --root <checkout>`)
is the structural gate on the packet.

---

## Stages (required for multi-stage work)

**Handoff path (all stages):** `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`.

**Integration branch:** `fix/qbt-object-manifest-continuation` from `main`. Stage sub-branches
`-s1` … `-s5`, each PR'd into the integration branch and closed with `/stage-done`. Do not stack on
`fix/qbt-9446-followups` or `codex/cdt-recovery-*`.

### Stage 1 — Human-reviewable test-object manifest gate

**Milestone:** A run stopped with `--objects-manifest-only` contains `test_objects_manifest.md`
listing every fixture alias with its bound scenarios, access mode, inventory candidates, and a
`decision`; a run without the flag cannot pass Stage 4.5 (even with `--skip-confirm`) while any row
is `unresolved` or the decisions are stale, but an already-approved run is never re-gated; Stage 5
applies `test_objects_decisions.json` exactly once per decisions digest (`create_new` really clears
every reuse marker) and stamps `inventory_reuse_manifest.json` rows it changed with
`decision_source: 'operator'`; a run with no decisions file is byte-identical to today.

**Branch:** `fix/qbt-object-manifest-continuation-s1`

**Packet:** `docs/plans/qbt-object-manifest-continuation/s1-work-items.json` (revision 2, readiness
checker clean; findings and dispositions in `s1-readiness-review.md`). Shared contracts (digest
dialect `sha256Bytes(canonicalLeanJson(..))`, `KNOWN_DECISIONS`, `source` enum, decision-input
precedence) are in the packet's `sharedContracts` block.

**Files touched:**
- new `scripts/lib/object-provisioning/testObjectManifest.mjs`, `accessMode.mjs` (pure build)
- new `scripts/lib/object-provisioning/testObjectManifestMd.mjs` (render + parse)
- new `scripts/lib/object-provisioning/testObjectDecisions.mjs` (pure Stage 5 apply)
- new `scripts/lib/pipeline/testObjectManifestStage.mjs` (Stage 2.7 I/O),
  `testObjectDecisionsGate.mjs` (Stage 4.5 gate)
- `scripts/lib/pipeline/userPlanApprovalStage.mjs` (gate before both arms)
- `scripts/lib/object-provisioning/objectCreationStage.mjs` (apply decisions once),
  `inventoryReuseDecision.mjs` (export `entryIdentity` only)
- `scripts/lib/run-context/workflowState.mjs`, `pipeline/stageDispatch.mjs`,
  `trace/stageDeclaredIo.mjs`, `trace/stageDeclaredOutputs.mjs`, `docs/stageLegendNotes.mjs`,
  `reference/stage-legend.md` (regenerated), `run-reporting/expectedUsageKeys.mjs`
- `scripts/run.sh` (`--objects-manifest-only`, Stage 2.7 in sequence)
- `SKILL.md` (2.7 row, `test_objects_decision` protocol; Cost Tracking moved to new
  `reference/cost-tracking.md`), `reference/cli-flags.md`, `templates/objects_to_create.md`
- tests mirrored under `scripts/test/object-provisioning/`, `scripts/test/pipeline/`,
  `scripts/test/run-context/`, `scripts/test/trace/`, plus `scripts/test/runShObjectsManifestOnly.test.mjs`

**Work items:** S1.1–S1.5

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Builder rows from the sanitized 44cca384 fixture | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifest.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs` | exit 0; 26 rows, none `missing`; `RPT_NormalObjectPrompt` row has 74 bound units, `access: 'mutate'`, `mutating_scenario_count ≥ 10`, one `SHARED_MUTABLE_FIXTURE` warning; `summary.unresolved === 0` |
| A2 | md ↔ decisions round-trip | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/testObjectManifestMd.test.mjs` | exit 0; parse(render(x), x) decisions equal x's rows; invalid token / missing oid / missing row throw `TEST_OBJECTS_DECISION_INVALID` |
| A3 | Stage 2.7 wiring + `--objects-manifest-only` | S1.3 `verification.commands[0]` (twelve files incl. `testObjectManifestStage.test.mjs`, `runShObjectsManifestOnly.test.mjs`, ratchets) | exit 0; STAGE_ORDER has 11 entries with `test_objects_manifest` at index 3; run.sh on a prepared run exits 0 after writing `test_objects_manifest.md`, no `test_progress/`, no decisions file; SKILL.md ≤ 620 lines |
| A4 | 4.5 fails closed on `unresolved` / stale | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/testObjectDecisionsGate.test.mjs skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs skills/qa-browser-test/scripts/test/pipeline/progressApprovalStage.test.mjs skills/qa-browser-test/scripts/test/pipeline/v3ApprovalStage.test.mjs` | exit 0; SpawnSignal to `spawn_manifest_test_objects.json` with `TEST_OBJECTS_UNRESOLVED` under `skip_confirm`; `block_code` persisted, status unchanged; completed approval never re-gated |
| A5 | Stage 5 applies decisions once | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/testObjectDecisions.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/inventoryReuseDispatch.test.mjs` | exit 0; `create_new` clears `reused_from_inventory`, `creation_route`, `operator_confirmed_reuse` and rewrites `creation_steps`; all-`reuse_inventory` is a no-op; stale digest throws before any write; second apply with same digest skipped |
| A6 | Whole skill suite | `npx vitest run skills/qa-browser-test` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Rendered manifest for the sanitized 44cca384 fixture | `renderTestObjectManifestMd` over the fixture, written by a one-off script to evidence | One row per alias; `RPT_NormalObjectPrompt` shows `mutate`, ≥ 10 mutating scenarios and a visible warning; Decision column editable; no host/user/password | `docs/handoffs/evidence/qbt-object-manifest/s1/test_objects_manifest.md` |
| E2 | Spawn manifest an orchestrator would receive | Copied from the A4 temp run | `type: test_objects_decision`, the unresolved alias, paths to the `.md` and decisions JSON | `docs/handoffs/evidence/qbt-object-manifest/s1/spawn_manifest_test_objects.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Manifest lists alias, bound scenarios, access, candidates, decision | A1, E1 |
| `--objects-manifest-only` stops after 2.7, no decisions file written | A3 |
| 4.5 blocks on `unresolved`/stale even with `--skip-confirm`; never re-gates approved | A4, E2 |
| Stage 5 applies decisions once; `create_new` really creates | A5 |
| No decisions file → byte-identical behaviour | A5 (no-op case), A6 |

### Stage 2 — Exclusive fixtures for mutating units

> **Revised by S2 packet rev 2 (2026-09-16); OD-1 / OD-2 approved by the operator 2026-09-16, see
> `docs/plans/qbt-object-manifest-continuation/s2-work-items.json`.** Clones are minted at Stage 2.7
> (binding rewrite in `objects_to_create`), not inside the freeze; the operator override is a plan
> `Fixture isolation:` declaration, not a capability token (QPO's `fixtureCompatibilityContract`
> rejects Requires tokens no fixture Provides). The isolation unit is the (scenario, surface) pair,
> so authoring + consumption share one clone (resolved assumption above).

**Milestone:** Running Stage 2.7 over the 44cca384 shape rewrites every mutating binding to an
exclusive clone alias `<base>__x<NN>` (33 clones for the 33 bound mutating scenarios; 0 fixtures
left mutated by two scenarios), `objects_to_create` carries the clone entries with `clone_of`, the
manifest `.md` shows clone rows, a "Fixture diversity" section and 0 `SHARED_MUTABLE_FIXTURE`
warnings, the unchanged freeze yields `checks[].fixture_name` = clone alias with units and
`expected_counts` byte-identical, every bound unit fragment names its clone on one `**Fixture:**`
line, Stage 5 provisions clones by Save As with the verified oid on the entry, and
`buildManifestLegacy` output is byte-identical to today.

**Branch:** `fix/qbt-object-manifest-continuation-s2`

**Files touched:**
- `scripts/lib/object-provisioning/accessMode.mjs` (existing from S1; add `deriveIsolation`)
- `scripts/lib/test-plan/{planGrammar,leadingDeclarations,parseQaPlan}.mjs` (`Fixture isolation:` declaration)
- `scripts/lib/object-provisioning/depClassifierBuilder.mjs` (bind-by-base-alias sentence)
- new `scripts/lib/object-provisioning/exclusiveClones.mjs`, `cloneSteps.mjs`, `exclusiveCloneApply.mjs`, `cloneRecipe.mjs`
- `scripts/lib/pipeline/testObjectManifestStage.mjs` (apply clones under `updateObjectsManifest`)
- `scripts/lib/object-provisioning/testObjectManifest{,Rows,Md}.mjs`, `testObjectDecisionsApply.mjs` (clone rows, diversity, `clone_from_inventory`)
- `scripts/lib/object-provisioning/objectCreationStage.mjs` (always-run `resolveCloneRoutesOnce`), `objectCreatorBuilder.mjs`, `inventoryReuseDecision.mjs`; `scripts/lib/unit-commit/commitObjectManifestSync.mjs` (oid fold, clone completeness)
- fixture inputs: `scripts/test/fixtures/bcin9446-shared-fixture/{qa_plan_input.sanitized.md,regenerate.mjs,render-manifest.mjs}`
- `templates/objects_to_create.md`, new `reference/fixture-isolation.md`, SKILL.md 2.7 row (≤ 620 lines)
- **not** touched: `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`, `progressScaffold.mjs` (proof only)
- tests mirrored; fixture `scripts/test/fixtures/bcin9446-shared-fixture/scenarios.json` regenerated with `matrix`

**Work items:** S2.1–S2.5

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Isolation derives from access or the plan declaration | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/accessMode.test.mjs skills/qa-browser-test/scripts/test/test-plan/parseQaPlan.test.mjs` | exit 0; Save / Save As → `exclusive`/derived; declared `shared` wins; conflicting declarations throw `FIXTURE_ISOLATION_CONFLICT`; fixture yields the 37 known mutating ids |
| A2 | Clone rewrite removes every shared mutated fixture from the unchanged freeze | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/exclusiveCloneFreeze.test.mjs` | exit 0; units and `expected_counts` deep-equal before/after; 33 clone aliases; 0 fixtures bound to two scenarios with a mutator; 56 distinct `fixture_name`; 5 `fixture_groups` |
| A3 | Legacy bytes unchanged | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/manifestSchemaCompat.test.mjs` + `git diff --stat -- skills/qa-browser-test/scripts/lib/coverage-contract` | exit 0; empty diff |
| A4 | Manifest clone rows, diversity, decisions | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning skills/qa-browser-test/scripts/test/pipeline/testObjectManifestStage.test.mjs skills/qa-browser-test/scripts/test/pipeline/testObjectDecisionsGate.test.mjs` | exit 0; 59 rows, 33 clone rows defaulting `clone_from_inventory`, 0 `SHARED_MUTABLE_FIXTURE`; 2.7 idempotent; no-mutator aggregate byte-identical |
| A5 | Stage 5 clone recipe + oid fold | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/cloneRecipe.test.mjs skills/qa-browser-test/scripts/test/unit-commit skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs` | exit 0; Save-As steps name source oid, folder, alias; ready `object_id` component lands on `entry.object_id`; non-clone prompts byte-identical |
| A6 | Fragment fixture line carries the clone alias | `npx vitest run skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs` | exit 0; scenario-36 units render `**Fixture:** RPT_NormalObjectPrompt__x36` on one line; no bound unit renders `(none)` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Manifest diversity section, before/after | S1 evidence manifest vs the S2.3 `--objects-manifest-only` render over the fixture | Before: 26 rows, 22 mutating scenarios on `RPT_NormalObjectPrompt`, 2 warnings; after: 59 rows, 0 warnings, clone rows like `RPT_NormalObjectPrompt__x36` with `clone_from_inventory` | `docs/handoffs/evidence/qbt-object-manifest/s2/diversity-before-after.md`, `s2/test_objects_manifest.md` |
| E2 | Rewritten aggregate and frozen manifest | A2 outputs written as JSON | 33 `source: 'clone'` entries with `clone_of`; `checks[]` for scenario-36 name the clone; groups 2 → 5 | `s2/objects_aggregate_after_clones.json`, `s2/freeze-after-clones.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One clone alias per bound mutating (scenario, surface); none shared | A2, A4, E1 |
| Clone provenance recorded (`clone_of`, `clone_owner`, `source: 'clone'`) | A2, E2 |
| Clones reviewed at 4.5 with a decision vocabulary | A4, E1 |
| Freeze unchanged in code; units/counts byte-identical | A2, A3 |
| Fragment fixture line names the clone | A6 |
| Stage 5 Save-As recipe and verified oid | A5 |

### Stage 3 — Same-run continuation with scope segments

**Milestone:** `--continue <KEY> --scenario <expr>` on a completed run appends a segment to
`execution_scope.json`, leaves prior results untouched, re-opens the manifest gate only for aliases
new to the union, provisions only new clones, and regenerates `final_report.md` /
`reverification_report.md` over the union; a differing `plan_sha256` or differing `envs` block of
`env_build_identity` (project/headless excluded) refuses with a named reason. A continuation binds a
fresh strategy-test run per segment under `strategy-test/segment-<kk>/` (OD-5).

**Branch:** `fix/qbt-object-manifest-continuation-s3`

**Files touched:**
- `scripts/lib/pipeline/directVerbs.mjs`, `scripts/run.sh`, `lib/continuation/*.mjs`, `run-context/continuationState.mjs`
- `scripts/lib/scenario-execution/{executionScope,scopeSegments,scopeScenarioIds}.mjs`
- `scripts/lib/object-provisioning/{scopeDeferral,testObjectManifestMd,testObjectDecisionsMd,testObjectDecisionsApply}.mjs`
- `scripts/lib/pipeline/{testObjectManifestStage,testObjectDecisionsGate,knowledgeSaveStage,executionStage,executionStageLifecycle}.mjs`
- `scripts/lib/run-reporting/{finalReportDispatch,finalReportStage,finalReportBuilder,expectedUsageKeys}.mjs`
- `templates/objects_to_create.md`, `reference/{cli-flags,continuation}.md`, `SKILL.md`
- tests under `scripts/test/{continuation,scenario-execution,object-provisioning,run-context,pipeline}/`

**Work items:** S3.1–S3.4

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Segment append keeps prior selection | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/executionScope.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/scopeSegments.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/scopeScenarioIds.test.mjs` | exit 0; `segments.length === 2`; union `selected_ids` = A ∪ B; prior ids' results untouched |
| A2 | Bare conflicting `--scenario` still fails closed | same files | throws the existing conflict message |
| A3 | Plan/env drift refuses | `npx vitest run skills/qa-browser-test/scripts/test/continuation/continuationPreconditions.test.mjs` | `reason: 'plan_sha256_mismatch'` / `'env_build_identity_mismatch'` (envs block only) |
| A4 | Delta manifest gate only for new aliases | `npx vitest run skills/qa-browser-test/scripts/test/pipeline/testObjectDecisionsGate.test.mjs skills/qa-browser-test/scripts/test/continuation/continuationManifestDelta.test.mjs` | exit 0; rows whose decision is already resolved (not `unresolved`) are not re-asked; only delta aliases can block |
| A5 | Continuation end-to-end on a temp run | `npx vitest run skills/qa-browser-test/scripts/test/continuation/continuationE2E.test.mjs` | exit 0; one run dir; report tallies cover the union |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Continuation artifacts after `--continue` | A5 temp run (`QBT_S3_EVIDENCE_DIR`) | Two segments, each with expression, `selected_ids`, `created_at`, request sha, `added_ids`, `added_scenario_ids`, `source_digest`; `run.json` records the continuation; `test_objects_manifest.md` shows Scope | `docs/handoffs/evidence/qbt-object-manifest/s3/execution_scope.json`, `run.json`, `test_objects_manifest.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Segment appended, prior results kept | A1, E1 |
| Conflict without `--continue` still fails closed | A2 |
| Drift refuses with reason | A3 |
| Manifest gate re-opens for delta only | A4 |
| Reports regenerate over the union in one dir | A5 |

### Stage 4 — First-class run invalidation

**Milestone:** `--invalidate <KEY> --reason-file <path>` marks a run invalidated in `run.json` and
`INVALIDATED.md` without moving it; `--resume`, `--continue`, and `--reuse-plan-from` refuse it with
`source_invalidated`; `show-status` lists invalidated runs separately and recognises legacy
hand-moved dirs (`invalidated-*`, `MOVED.md`, and minted runs renamed under `runs/`) and leaves
migrated `legacy-*` runs active.

**Branch:** `fix/qbt-object-manifest-continuation-s4`

**Files touched:**
- new `scripts/lib/run-context/runInvalidation.mjs` (pure marker build + legacy detection)
- new `scripts/lib/run-context/runInvalidationIo.mjs`, `runInvalidationCli.mjs`, `showStatusInvalidation.mjs`
- new `scripts/lib/pipeline/stageInvalidationGuard.mjs`
- `scripts/lib/run-context/showStatus.mjs` (net-negative; helpers extracted)
- `scripts/lib/pipeline/stageDispatch.mjs` (one-line `refuseIfInvalidated` before post-completion lifecycle)
- `scripts/lib/test-plan/planReuseFingerprint.mjs` (S4.2 extends `sourceIsInvalidated`)
- `lib/run-trace/runId.mjs` (read-only `parseRunId`)
- `reference/cli-flags.md`, `SKILL.md`
- tests under `scripts/test/run-context/`, `scripts/test/pipeline/stageDispatchInvalidated.test.mjs`

**Work items:** S4.1–S4.2

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Marker written, dir not moved | `npx vitest run skills/qa-browser-test/scripts/test/run-context/runInvalidation.test.mjs` | exit 0; `run.json.invalidated.sha256` equals reason-file sha; path unchanged |
| A2 | Resume/continue/reuse refuse | `scripts/test/pipeline/stageDispatchInvalidated.test.mjs` + `scripts/test/continuation/continuationPreconditions.test.mjs` + `scripts/test/continuation/continuationE2E.test.mjs` + `scripts/test/runShObjectsManifestOnly.test.mjs` + `test-support/tests/qbtRatchetGate.test.mjs` | `source_invalidated` for all three entries; E2E fixtures and ratchet stay green |
| A3 | Legacy dirs recognised | same file with a fixture modelled on `invalidated-review-*/MOVED.md` and `runs/strategy-test/` | classified `invalidated (legacy)` |
| A4 | show-status lists them apart | `npx vitest run skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs` | exit 0; section "Invalidated runs" present |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | `INVALIDATED.md` | A1 temp run | Reason text, timestamp, sha, the sentence "do not resume, continue, or reuse this run" | `docs/handoffs/evidence/qbt-object-manifest/s4/INVALIDATED.md` |
| E2 | Four refusal lines | A2 temp runs | runStage `RUN_REFUSED (source_invalidated)`, `invalidate --check` same line, `CONTINUATION_REFUSED (source_invalidated)`, `plan_reuse.json` `skipped_reason: source_invalidated` | `docs/handoffs/evidence/qbt-object-manifest/s4/refusals.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Marker without move | A1, E1 |
| Three entries refuse | A2 |
| Legacy dirs recognised | A3 |
| Status lists separately | A4 |

### Stage 5 — Readable, object-resolving reports

**Milestone:** For a 44cca384-shaped run the final report renders the 35 selected units in full and
the 127 excluded units as a per-family one-line summary; matrix rows carry scenario titles; both
reports contain a native "Test objects" table resolved from manifest bindings (inventory-reused and
cloned alike); `campaign_report.md` rolls up runs and segments under the key dir.

**Branch:** `fix/qbt-object-manifest-continuation-s5`

**Files touched:**
- `scripts/lib/run-reporting/finalReportScenarios.mjs`, `finalReportBuilder.mjs` (collapse excluded; titles)
- `scripts/lib/run-reporting/reproReportBuilder.mjs` (`resolveUses` via manifest; objects table)
- new `scripts/lib/run-reporting/testObjectsTable.mjs` (pure)
- new `scripts/lib/run-reporting/campaignReport.mjs` + I/O
- tests mirrored under `scripts/test/run-reporting/`

**Work items:** S5.1–S5.3

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Excluded units collapse | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting/finalReportCoverage.test.mjs` | exit 0; report has 0 occurrences of a per-unit `EXECUTION_SCOPE_EXCLUDED` block and 1 summary line per excluded family; tallies still count 127 |
| A2 | Matrix rows use titles | same file | no `display_id` placeholder where a `scenario_titles[]` entry exists |
| A3 | Test objects table resolves reused objects | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting/testObjectsTable.test.mjs` | exit 0; a `reuse` decision row resolves to alias/title/oid/folder/open URL with `uses: []` in test_progress |
| A4 | Campaign rollup | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting/campaignReport.test.mjs` | exit 0; two runs + one segment → one row per scenario with latest status and provenance; invalidated run listed apart |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final report rendered from the sanitized 44cca384 fixture | A1 output | Under 400 lines; selected units readable; one "Excluded by scope" block; matrix rows read as sentences | `docs/handoffs/evidence/qbt-object-manifest/s5/final_report.md` |
| E2 | Test objects table | A3 output | Same columns as the operator's hand-made 409eed87 table (alias, role, title, oid, folder, open); inventory-reused rows resolved | `docs/handoffs/evidence/qbt-object-manifest/s5/test-objects-table.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Excluded units collapse, tallies preserved | A1, E1 |
| Titles in matrix | A2, E1 |
| Native objects table incl. reused | A3, E2 |
| Campaign rollup | A4 |

---

## After this plan (not a stage)

- Propose `isolated-clone` / `exclusive` as a QPO fixture-capability grammar token on the
  `qpo-improvement-clusters` map so plans can declare it and QBT's derivation becomes a fallback.
- Re-run the BCIN-9446 Save/Save As family through Stage 1–5 as a matched pilot against 409eed87
  (same arms, accounts, build) to confirm the default path reproduces the hand-built delta plan's
  blocked = 0 / out_of_scope = 0 shape.
- A shared `invalidated` run status in `lib/run-trace` (`classifyRunStatus`, `resolveLatestRunDir`)
  so dashboards and latest-run resolution skip invalidated runs (OD-S4-4 / XS-6).
- Finalize the bound strategy-test run when a qa-browser-test run is invalidated (OD-S4-4).
