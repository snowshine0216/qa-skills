# Design: Teach qa-browser-test + strategy-test to consume the `sub-object-v1` matrix schema

**Date:** 2026-06-01
**Feature:** BCED-4819 sub-object schema — teach the creator/executor agents to consume it
**Status:** Approved (design), pending implementation plan

## 1. Problem

`output/qa-browser-test/BCED-4819/objects_to_create.json` was rewritten to a new
`sub-object-v1` **matrix** schema. The qa-browser-test pipeline and its three core
agents only understand the *old* shape: top-level `strategy_objects[]` /
`standalone_files[]` arrays keyed by `name`, with prose `creation_steps` and a flat
one-subagent-per-object build model.

Under the new file the pipeline silently no-ops or crashes:

- The seed-ingestion gate at `runStage.mjs:312-318` rejects the file — `RECOGNIZED`
  does not include `objects`, so `--objects-to-create` fails validation.
- `normalizeSeed` (`seedNormalizer.mjs`) would lossily flatten the file, dropping
  `parent` / `chapter` / `page` / `kind` / `layout` / `targets` / `members`.
- `objectsManifest.updateEntryStatus` / `summarizeStatus` read `.strategy_objects`
  keyed by `.name` — the new file has neither.
- `runStage.runObjectCreation` filters `strategy_objects[]` and dispatches one
  subagent **per object** — wrong for "one dashboard `DB1` with ~100 nested widgets".
- `testPlanBuilder.formatObjectsContext`, `objectCreatorBuilder`,
  `standaloneFileCreatorBuilder`, `progressMdWriter`, `reconciler` all key off the
  old arrays / `.name`.
- No phase / multi-file gating exists anywhere today.

## 2. The new schema (`sub-object-v1`, matrix variant)

Top-level keys: `feature`, `title`, `schema_version: "sub-object-v1"`, `description`,
`environment`, `source_matrix`, `conventions`, `deferred`, `open_questions`,
`chapters[]`, `objects[]`.

- **`chapters[]`** — 8 chapters = Excel rows (one selector/group kind each). Each has
  `n`, `name`, `kind`, `scope`, and `pages[]`.
- **`pages[]`** (inside a chapter) — Excel columns = placement × layout. Each has
  `id` (e.g. `"1.2"`), `label`, `placement` (`page` | `panel`), `layout`
  (`auto` | `freeform-layout`), `objects[]` (object **ids** on that page),
  `operations[]` (`Duplicate` | `Copy To` | `Format-preserve`).
- **`objects[]`** — ~100 entries keyed by **`id`** (not `name`). Fields:
  `id`, `name`, `type`, `kind`, `chapter`, `page`, `parent` (containment — points to
  another object id or `DB1`), `targets[]` (selector → viz ids), `members[]`
  (group member ids), `layout`, `status`, `notes`, `created`. Exactly one object has
  `type: "dashboard"` (`id: "DB1"`); everything else is nested inside it via `parent`.
- **`status`** enum: `planned` | `insert_verified` | `creation_recipe_unverified`
  | `product_gap`.

There is **no** `strategy_objects` key, **no** `standalone_files` key, and **no**
per-object `phase` field. The earlier atomic/composite variant
(`legacy/objects_to_create.prematrix.json`, with `phase` + a two-file gate) is
**superseded** and now lives under `legacy/`.

## 3. Decisions (resolved during brainstorming)

1. **Canonical model = matrix** (current `objects_to_create.json`). Treat the
   TODOs.md atomic/composite + two-file-gate wording as stale; update TODOs.md.
2. **Scope = plumbing + status reconciliation.** Teach the agents/pipeline to consume
   the matrix schema, and reconcile the stale `creation_recipe_unverified` flags
   against current `strategy-test` recipe reality. **No** live browser
   recipe-discovery for the genuinely-partial kinds.
3. **Stage 5 build unit = one subagent per page.** Iterate pages in chapter→page
   order; each page subagent reuses the `DB1` authoring session, builds that page's
   objects honoring `parent` containment + build order, saves, marks `created:true`.
4. **Architecture = central matrix-aware adapter** (one pure module owns all
   `sub-object-v1` knowledge); stage runners detect the schema at the read edge and
   route to matrix code paths. Two new dispatch primitives only: per-page build unit
   (Stage 5) and chapter-gate (Stage 6). Legacy paths untouched.

`strategy-test` recipe coverage (TODO #4) is **already ~91% done** — verified
create+bind recipes exist for Element/Value, Attribute/Metric, Panel Selector,
Information/Selector Window, Panel Stack, free-form layout, groups, and
Text/Image/HTML widgets. Genuinely partial: Parameter Selector target-bind (product
UI blocker), Selector Panel source-bind (tooling blocker), Form Panel commit. These
keep accurate `insert_verified` / `product_gap` status; we do not attempt to close
them in this effort.

## 4. Architecture

### 4.1 New module — `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`

Pure functions, no I/O, fully unit-testable. The single home for matrix knowledge.

| Function | Signature → return | Purpose |
|---|---|---|
| `isSubObjectV1(manifest)` | → bool | `schema_version === 'sub-object-v1' && Array.isArray(objects)` |
| `parseMatrix(manifest)` | → `Model` | Build internal model (below). Throws on structural violations (orphan `parent`, page object id not in `objects[]`). |
| `pageBuildUnits(model)` | → `PageUnit[]` | Pages in chapter→page order; each unit's objects topo-sorted so containers precede contents. |
| `buildOrderWithinPage(page, objectsById)` | → `Object[]` | Topo sort by `parent` within one page. |
| `scenariosFromMatrix(model)` | → `Scenario[]` | One scenario per (page × operation), tagged `chapter`, `page`, `operation`, `uses[]`. Deterministic ids (`c<ch>p<page>-<op-slug>`). |
| `isScenarioUnblocked(scenario, passedSet, model)` | → bool | Chapter-ascending gate; plus prerequisite gate for `freeform-layout` pages (see §6). |
| `updateObjectCreated(manifest, id, fields)` | → manifest | **id-keyed** status update over `objects[]`. |
| `statusRollup(model)` | → counts | Per-page / per-chapter created + status tallies. |
| `recipeStatusMismatches(model, coverageMap)` | → report[] | Flag `creation_recipe_unverified` objects whose `kind` is known-verified. |

**Internal `Model`:**

```
{
  schema: 'sub-object-v1',
  dashboard: { id, name, target_location, status, created },
  chaptersInOrder: [{ n, name, kind, scope, pages: [pageId...] }],
  pages: [{ id, label, chapter, placement, layout, operations, objectIds }],
  objectsById: { <id>: <objectEntry> },
  gate: { type: 'chapter-asc', prerequisites: [{ name, blocksLayout: 'freeform-layout' }] }
}
```

`KNOWN_VERIFIED_KINDS` (tiny co-located set, sourced from strategy-test docs) backs
`recipeStatusMismatches`. It is data, not behavior — kept small and commented with
the strategy-test file each entry derives from.

### 4.2 Schema-aware routing at the read edge

Stage runners that read `objects_to_create.json` call `isSubObjectV1()` and branch:
matrix path → `subObjectV1.mjs`; otherwise the existing legacy path runs unchanged.
No module grows a second full implementation; the matrix branch delegates to the
adapter.

## 5. Per-stage changes

### Stage 1 — seed ingestion (`runStage.mjs`, `seedNormalizer.mjs`)
- Add `objects` to `RECOGNIZED` **or** accept `schema_version === 'sub-object-v1'` in
  the validity check (`runStage.mjs:312`).
- `normalizeSeed`: detect sub-object-v1 → **pass through preserving** `chapters`,
  `objects`, `environment`, `conventions`, `open_questions`; stamp
  `seed_metadata.schema = 'sub-object-v1'`; emit counts for the debug log. Do **not**
  flatten into the old arrays.
- Resume guard (TODOs follow-up): if `seed.json` exists but
  `seed.normalized.json` is missing/corrupt, re-normalize before proceeding.

### Stage 2 — `qa-dep-classifier.agent.md` (+ `.github/agents/` mirror)
- New "**sub-object-v1 (matrix) mode**" section documenting the schema
  (chapters/pages/objects/parent/targets/members/status) and the single-dashboard
  rule.
- In audit/seed mode with a matrix seed: **enrich, never reshape** — fill missing
  `notes`, and **reconcile `status`** by consulting strategy-test recipe coverage
  (correct stale `creation_recipe_unverified`). Re-emit `chapters`/`objects` intact.

### Stage 3 — planner (`testPlanBuilder.mjs`, `qa-test-planner.agent.md`)
- Matrix branch in `formatObjectsContext`: emit a **DB1 build-inventory grouped by
  chapter → page** (tree), replacing the two flat prerequisite tables.
- `test_progress.md` scenario sections generated **chapter → page → operation**
  (`Duplicate` / `Copy To` / `Format-preserve`), `**Uses:**` referencing object ids
  + names. Scenario ids come from `scenariosFromMatrix`.

### Stage 5 — per-page build
Modules: `runStage.runObjectCreation`, `objectCreatorBuilder.mjs`,
`objectsManifest.mjs`, `reconciler.mjs`, `progressMdWriter.mjs`,
`qa-object-creator.agent.md`.
- Iterate `pageBuildUnits(model)` in order. For each page, build a
  `qa-object-creator` request whose task: *open/continue the DB1 authoring session;
  ensure page `<id>` exists at the right placement+layout; build these objects in
  containment order honoring `parent`; for each, follow the strategy-test recipe for
  its `kind`; bind `targets`/`members`; mark `created`; save.*
- Container dir becomes `objects/<pageId>/` (`result.json` lists per-object
  created/partial/failed). Honor `created:true` to skip done objects/pages (resume).
- `objectsManifest` / `reconciler` / `progressMdWriter` become **id-keyed +
  matrix-aware** (status updates by object id; pending = `created:false` grouped by
  page; rollup per page/chapter).
- `qa-object-creator.agent.md` gains a "**build a page into DB1**" mode (multi-object,
  containment-ordered, single shared session).

### Stage 6 — chapter-gated single plan
Modules: `scenarioRunner.mjs`, `qa-scenario-executor.agent.md`.
- **Reframes TODO #3**: single matrix `test_progress.md` with a **chapter-order gate**
  (don't dispatch chapter N+1 scenarios until all chapter N scenarios PASS), via
  `isScenarioUnblocked`. Not the stale two-file atomic/composite split.
- Executor receives per-scenario page context (objects, recipe notes, operation).

### Stage 4 / 8 — verify-only
Reviewer and summarizer are scenario/text-centric; expected no change. Confirmed
during testing; add a matrix note to rubrics only if a gap surfaces.

## 6. Gate model (Stage 6)

Default `gate.type = 'chapter-asc'`: scenario for chapter N is unblocked only when
every chapter `< N` scenario is PASS. Plus a **prerequisite gate** derived from
`open_questions`: pages with `layout: 'freeform-layout'` are blocked until the
freeform-layout authoring recipe is verified. "Verified" is a **static coverage
check** against the same `KNOWN_VERIFIED_KINDS` source used for reconciliation (§7) —
keyed `freeform-layout-authoring`. With current strategy-test coverage
(`layout-modes.md` is verified) this prerequisite is satisfied by default, so the
gate is a no-op today; the mechanism exists so a future matrix file referencing an
unverified layout recipe blocks correctly rather than failing mid-build. The gate is
declarative in the `Model`; if a matrix file carries an explicit top-level `gate`,
the adapter honors it, else it synthesizes `chapter-asc`.

## 7. Status reconciliation

- **Semantic** reconciliation: the qa-dep-classifier agent corrects `status` by
  reading strategy-test recipe coverage during audit (no new data file).
- **Deterministic** safety net: `recipeStatusMismatches(model, KNOWN_VERIFIED_KINDS)`
  flags any `creation_recipe_unverified` object whose `kind` is known-verified, so a
  unit test / CI catches stale flags. Reported, not auto-mutated.

## 8. Error handling

- `parseMatrix` throws on: object referenced by a page but absent from `objects[]`;
  `parent` pointing at a non-existent id; a containment cycle; >1 or 0 dashboard.
- Build-order topo sort detects cycles and throws with the offending ids.
- Stage 5 page subagent: partial page → `result.json` records per-object errors;
  page marked partial; pipeline continues to next page; failed objects keep
  `created:false` for resume.
- Gate: if a chapter never reaches all-PASS, later chapters stay blocked and are
  reported as `blocked` (not silently skipped).

## 9. Testing strategy (TDD, no live browser)

- **Unit (pure):** every `subObjectV1.mjs` function, using the real BCED-4819
  `objects_to_create.json` and a legacy file as fixtures. Cover: detection,
  parse + structural errors, per-page build order (containment), scenario derivation,
  chapter-gate blocking/unblocking, id-keyed status update, rollup,
  recipe-status-mismatch.
- **Routing:** each touched stage runner picks the matrix vs legacy path correctly
  (matrix file → adapter; legacy file → existing behavior unchanged — regression
  guard via existing tests).
- **Subprocess smoke:** `runStage.mjs` Stage 1 accepts a matrix `--objects-to-create`
  seed (no longer rejected); Stage 5 builds non-empty per-page requests; Stage 6
  enumerates gated scenarios. `spawnSync(process.execPath, [...])` from skill root.
- All existing qa-browser-test tests must stay green (legacy path is the regression
  baseline).

## 10. Out of scope

- Live browser recipe-discovery for Parameter Selector target-bind, Selector Panel
  source-bind, Form Panel commit (remain accurately flagged).
- Re-introducing the atomic/composite two-file model.
- Generalizing beyond `sub-object-v1` (legacy + matrix only; adapter keys off
  `schema_version`).

## 11. Docs to update

- `TODOs.md`: mark #4 mostly-done (recipes exist; list the 3 remaining partials);
  reframe #3 from two-file gate → single-file chapter-gate; note matrix supersedes
  atomic/composite.
- `skills/qa-browser-test/templates/objects_to_create.md` and `templates/test_progress.md`:
  document the matrix shape alongside the legacy shape.
- `skills/qa-browser-test/SKILL.md`: Stage 5 protocol note for per-page builds.

## 12. Affected files (summary)

New: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs` + its test file.
Modified: `runStage.mjs`, `seedNormalizer.mjs`, `objectsManifest.mjs`,
`objectCreatorBuilder.mjs`, `testPlanBuilder.mjs`, `progressMdWriter.mjs`,
`reconciler.mjs`, `scenarioRunner.mjs`; agents `qa-dep-classifier.agent.md`,
`qa-object-creator.agent.md`, `qa-scenario-executor.agent.md`,
`qa-test-planner.agent.md` (+ `.github/agents/` mirrors where they exist);
`templates/objects_to_create.md`, `templates/test_progress.md`, `SKILL.md`,
`TODOs.md`.
