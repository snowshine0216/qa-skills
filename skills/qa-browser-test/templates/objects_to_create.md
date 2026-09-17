# objects_to_create.json — Template (Stage 2)

Stage 2 (`qa-dep-classifier`) produces this aggregate listing every test dependency.
All items start with `status: "pending"`; Stage 5 updates status as subagents complete.

> **Canonical storage (ADR 0027).** The classifier still STAGES this aggregate as one
> JSON document (`classifier-output.json` staging, with warn/fail size ceilings — the
> staging step is NOT made untruncatable by the canonical store). On promotion, every new
> run persists it as the canonical `objects_to_create/` DIRECTORY — `manifest.json` +
> `metadata.json` + `shards/*.json`, for both this flat schema and `sub-object-v1` — and
> all later mutations go through the object repository under the unit commit lock.
> Immutable aggregate snapshots land at `derived/objects_to_create.<sha256>.json`. A
> legacy monolithic `objects_to_create.json` remains readable, but mutating it requires
> `run.sh migrate-run-artifacts <runDir>` first (exact source bytes archived at
> `archive/objects_to_create.v1.json`).

## Schema

```json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": { "columns": ["year", "month", "day"], "rows": [["2024","01","01"]] },
      "when_to_use": "Used by scenario-12.",
      "scenarios": ["scenario-12"],
      "status": "pending"
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/BCED-4945/",
      "when_to_use": "Used by scenario-08.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08"],
      "env_info": {},
      "status": "pending",
      "result_path": null,
      "errors": [],
      "attempts": 0,
      "last_attempt_at": null,
      "findings_synced_files": []
    }
  ]
}
```

## Status enum

- `pending` — Stage 5 has not dispatched a subagent yet.
- `in_progress` — Subagent dispatched; result file not on disk yet.
- `created` — Object exists; no errors.
- `partial` — Object container exists but one or more components failed (see `errors[]`).
- `failed` — Object could not be created.
- `blocked` — Dispatch is refused until an upstream dependency is unblocked.
- `out_of_scope` — Terminal: Stage 5 will not dispatch this entry. Two producers share this status and are distinguished by `status_reason.code` (see below).

## status_reason.code

`status_reason` is `{ code, detail }` when present.

| `status_reason.code` | Producer | Meaning |
|---|---|---|
| *(absent)* | v3 freshness reconcile (`reconcileObjectsToCreate`) | Plan/manifest crosswalk marked every referencing iteration binding unreachable; the object is descoped as stale. Status is `out_of_scope` with no `status_reason`. |
| `EXECUTION_SCOPE_DEFERRED` | Stage 2.7 scope deferral (`deferOutOfScopeEntries`) | Exclusive clone whose `clone_owner.scenario_id` is outside the frozen execution scope. Status is `out_of_scope`, `created` is false. Continuation un-defers the delta back to `pending`. |

## deferred_at / undeferred_by

- `deferred_at` — ISO timestamp stamped when Stage 2.7 marks a clone `out_of_scope` with `EXECUTION_SCOPE_DEFERRED`.
- `undeferred_by` — `{ segment, at }` stamped when a continuation returns that clone to `pending`; `status_reason` is dropped.

## errors[] shape

Each entry: `{ component, code, message, screenshot, captured_at }`. The `screenshot` path is relative to the run-dir root so the run dir is portable as a tarball.

## Naming Rules

- **Standalone files**: descriptive kebab-case or snake_case with correct extension
  (e.g. `test_prompt_3col.csv`, `user_list_admin.csv`)
- **Strategy objects**: clear prefix + PascalCase
  (e.g. `QA-AttrQual-Category-Dashboard`, `QA-Prompted-SalesReport`)
- Names are meaningful identifiers — not generic placeholders like `file1` or `dashboard_1`
- `env_info: {}` always empty from Stage 2 — orchestrator fills values in Stage 5 via `AskUserQuestion`
- `status: "pending"` everywhere from Stage 2 — Stage 5 updates as subagents complete

## Source enum

- `seed` — entry came from a user-supplied `--objects-to-create` file (Stage 1 normalized).
- `audit_inferred` — entry was added by Stage 2's audit because the QA plan required it but
  the seed did not list it.
- `derived_from_plan` — entry was synthesized from scratch by Stage 2 (no seed supplied).
  Stage 2 always emits this value; it is present in every from-scratch run.
- `inventory` — entry is satisfied by an inventory object and must not be created
  (`reused_from_inventory: true`).
- `operator` — entry state was set by an operator test-object decision (`operator_provided`,
  or `create_new` that replaced an inventory-sourced reuse).
- `clone` — exclusive Save-As copy of another strategy object, minted for one mutating
  `(scenario, surface)` owner.

`operator_decision` is `{ decision, decided_at }` recorded when Stage 5 applies a test-object
decision. `creation_steps_before_decision` preserves the original `creation_steps` when
`create_new` prefixes a fresh-create instruction.

## Clone entries

A `source: clone` strategy_object is an exclusive Save-As copy of a base entry. Fields
(qbt-objects-clone-entry/v1, additive on the existing entry shape):

- `clone_of` — base entry name the clone is copied from
- `clone_owner` — `{ scenario_id, surface|null }`, the one owner whose bindings were rewritten
- `source_object_id` — base object id at mint time, or null
- `depends_on` — `[base.name]` so Stage 5 orders base-before-clone
- `physical_base` — the clone alias itself (alias-collapse key; never the base)
- `aliases` — `[]`
- `source` — `clone`

## typed_payload (optional)

Present when the seed entry came from a rich-schema category. Holds extras like
`shape`, `purpose`, `owner`, `source_dashboard`, `captured_manipulations`, `documentID`, or
`profile`. Stages downstream of Stage 2 may read these fields for richer context but are not
required to.

## seed_metadata (top-level, optional)

Present when a seed was supplied. Carries `creation_invariants`, `best_effort_setup_notes`,
and `backward_compatibility_notes` from the original seed file unchanged.

## sub-object-v1 (matrix) shape (alongside the legacy shape above)

A matrix seed describes ONE dashboard plus its nested sub-objects, instead of the
`strategy_objects[]`/`standalone_files[]` arrays. Top-level keys: `feature`, `title`,
`schema_version: "sub-object-v1"`, `description`, `environment`, `source_matrix`,
`conventions`, `deferred`, `open_questions`, `chapters[]`, `objects[]`.

```json
{
  "schema_version": "sub-object-v1",
  "environment": { "role": "library", "target_location": "/Shared Reports/BCED-4819/", "version": "Library 26.07" },
  "chapters": [
    { "n": 1, "name": "Element / Value Filter", "kind": "Element / Value Filter", "scope": "selector",
      "pages": [
        { "id": "1.1", "label": "1.1 … This Page · Auto", "placement": "page", "layout": "auto",
          "objects": ["V1_1", "S1_1"], "operations": ["Duplicate", "Copy To", "Format-preserve"] }
      ] }
  ],
  "objects": [
    { "id": "DB1", "name": "QA-BCED4819-TestBench", "type": "dashboard", "status": "planned", "created": false },
    { "id": "V1_1", "name": "C1.1 Grid (target)", "type": "viz", "kind": "Grid", "chapter": 1, "page": "1.1 …", "parent": "DB1", "status": "planned", "created": true },
    { "id": "S1_1", "name": "C1.1 Element / Value Filter", "type": "selector", "kind": "Element / Value Filter", "chapter": 1, "page": "1.1 …", "parent": "DB1", "targets": ["V1_1"], "status": "planned", "created": false }
  ]
}
```

Object fields: `id` (the key — not `name`), `name`, `type` (`dashboard`/`dataset`/`parameter`/
`viz`/`selector`/`panel-stack`/`information-window`/`group`/`other`), `kind`, `chapter`, `page`,
`parent` (containment → another id or `DB1`), `targets[]` (selector → viz ids), `members[]`
(group member ids), `layout`, `status`, `notes`, `created`. Exactly one `type:"dashboard"`
(`DB1`); `dashboard`/`dataset`/`parameter` objects need not appear on any page.

Matrix `status` enum: `planned` | `insert_verified` | `creation_recipe_unverified` |
`product_gap` (distinct from the runtime `pending`/`in_progress`/`created`/`partial`/`failed`/
`blocked`/`out_of_scope` enum the pipeline writes during Stage 5).
