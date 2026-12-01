---
name: strategy-object-inventory
description: Owns a committed, env-keyed inventory of reusable test objects at environments/<env-id>/inventory/. CLI verbs scan (browser walk via strategy-test) / query (pure read API with deterministic token-overlap ranking) / record (idempotent upsert; new reports and dashboards must be named RPT_/DSH_) / record-content (record what a report holds from the definition the app fetched) / rebuild (regenerate metadata.json from the shards after a hand edit or merge conflict). Consumers query it so QA reuses existing objects instead of re-creating them.
version: 0.3.0
command: bash skills/strategy-object-inventory/scripts/run.sh
---

# strategy-object-inventory

Single owner/writer of `environments/<env-id>/inventory/`. `env-id` = first host
label of the env URL (e.g. `tec-l-1183620`), overridable with `--env-id`.

## Verbs

| Verb | Purpose |
|---|---|
| `scan [--env-id X] [--root path]... [--deep]` | Browser-walk the configured `scan_roots` (login as `mstr1`, BI Web `mstrWeb` by default) and merge results. `--deep` opens each object for ids/capabilities. Requires `STRATEGY_OBJECT_INVENTORY_BROWSER=1` + playwright-cli + strategy-test; otherwise exits `3` (`BROWSER_CAPTURE_UNAVAILABLE`). |
| `query --env-id X [--keywords k] [--type t] [--feature f] [--on-grid kind] [--limit n]` | Pure, fast read API (no browser). Prints a JSON array. Deterministic token-overlap ranking over `name + folder_path + capabilities + feature_tags` + the recorded `grid` unit names and kinds (camelCase names like `mdxReport` are split, so they match `mdx` too). Zero-overlap rows are dropped when `--keywords` tokenizes to at least one term; a keywords string with no tokens at all (e.g. pure punctuation) ranks nothing and leaves rows as-is. `--keywords` only ever ranks — it never narrows, even when a token names an object type, and `object_type` is not itself ranked (it is low-cardinality, so matching it would admit every object of that type). Pass `--type` to narrow: `--type report --keywords mdx`. `--on-grid <kind>` keeps only objects whose recorded `grid` has a unit of that kind on page-by, rows or columns (Report Objects do not count): `--type report --on-grid custom-group`. |
| `record --env-id X --json '<object>'` | Idempotent single-object upsert on merge key `(folder_path, name)`. A new report or dashboard row must follow the naming contract (below). |
| `record-content --env-id X --definition <file> [--name RPT_… --folder <path>]` | Record what a report holds: reads a report definition the app already fetched (saved as JSON) and writes its `grid` onto the row with the same object id, else the row named `--name` in `--folder` (filling a missing `object_id`). Every other field of the row is kept. With no matching row, `--name` and `--folder` create a `created` report row; without them it fails with `INVENTORY_OBJECT_NOT_FOUND`. Prints `{"name", "created"}`. See Report content. |
| `rebuild --env-id X` | Repair path: regenerate `metadata.json` (counts, digests, `total_objects`) from the five shard files. Use after a hand-edited shard, or after resolving the `metadata.json` git conflict that any two branches which both ran `record` will produce. Quarantines stray non-dot files out of `inventory/` rather than deleting them; dot-prefixed files placed inside `inventory/` are never quarantined and do **not** survive a rebuild, since promotion swaps the whole directory and only the six canonical files are regenerated. Fails loudly if the shards themselves are unparseable, violate the layout invariants, or carry an entry whose `object` is not a plain object with a string `name` (a rebuild-only check, since `others.json` accepts any type and rebuild is the only path that could stamp a valid digest over garbage) — it repairs metadata, it never invents data. If `metadata.json` is too corrupt to parse, `env` / `scan_roots` / `last_scanned_at` reset to the seed and the CLI says so; re-run `scan` to repopulate them. A leftover `.inventory-rollback` from an interrupted write is resolved first: a **valid** one blocks the rebuild (`INVENTORY_REBUILD_BLOCKED`) because it is the intact copy recovery restores — run any other verb to recover, then rebuild if still needed (if the active directory holds hand edits you meant `rebuild` to adopt, recovery will shelve them as `.inventory-invalid-active-*` and restore the rollback snapshot instead — nothing is lost, but re-apply the edits and rebuild again rather than assuming they were adopted); an **invalid** one is quarantined as `.inventory-invalid-rollback-*` and the rebuild proceeds. |

## Store

Repo-root `environments/<env-id>/inventory/` (committed, diffable) — a v2 shard directory of
exactly six files: `metadata.json` plus one shard per category (`report.json`, `dashboard.json`,
`document.json`, `user.json`, `others.json`). Each shard holds `{ position, object }` entries;
`position` is the object's index in the single aggregate order, so reassembly is exact and
order-preserving regardless of how objects distribute across categories. `metadata.json` carries
`schema_version`, `env`, `scan_roots`, `last_scanned_at`, `total_objects`, and a per-shard
`{ file, count, sha256 }` digest that every read verifies.

All production reads and writes go through the repository boundary
(`scripts/lib/inventoryRepository.mjs`: `readInventory` / `updateInventory` /
`initializeInventory` / `rebuildInventory`), which holds the per-environment lock and runs crash
recovery before it reads — `rebuildInventory` excepted, since recovery throws on exactly the
invalid state it repairs. Writes stage a full snapshot in a sibling directory and promote it by directory swap, so an
interrupted write is recovered from `.inventory-rollback` on the next locked access. Never read or
write the shard files directly. Browser capture runs **outside** the lock; only the final merge is
locked.

Every directory-existence check (the read fast path's environment-directory check, and every
`classifyDirectory` call the nine-state recovery matrix depends on) treats only `ENOENT` and
`ENOTDIR` as genuine absence — both mean "no directory could ever be here" and are read as
`false`/`missing`. Any other `stat()` failure (`EACCES`, `EIO`, ...) is a real fault, not absence,
and throws `INVENTORY_ACCESS_FAILED` naming the offending `path`; it is never silently downgraded
to an empty seed or a `missing` classification.

Merge key `(folder_path, name)` case-insensitive. Adds/updates only — never auto-deletes;
`source:"created"` rows are never clobbered by a scan. `last_seen_at` is recorded so an
opt-in `--prune` can come later.

Every write path (`record`, `scan`) requires a non-empty string `name` on each
recorded object — enforced once, in `mergeObjects` (`inventoryMerge.mjs`), the common choke point
all three funnel through. An object without one fails with `INVENTORY_OBJECT_INVALID` and the
store is left unchanged, so a sanctioned verb can never write the one kind of entry `rebuild`
already refuses to promote.

The superseded v1 monolithic file is retained for audit only at
`environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`. No runtime code path
reads it; there is no fallback to v1.

## Naming contract

A report or dashboard that QA creates carries its type in its name: `RPT_` for a report, `DSH_` for a dashboard
(`lib/namingContract.mjs`, `OBJECT_NAME_PREFIXES`). `record` and `record-content` refuse a **new** report or
dashboard row without its prefix (`INVENTORY_OBJECT_INVALID … must start with RPT_`). Rows already in the store and
rows a `scan` finds keep their names, so older objects can still be updated. Other types are not checked; plans
use `FLT_` (filter) and `TPL_` (template) by convention.

## What to record

Record only objects built new. An object made by duplicating one already in the inventory (a per-case copy, a
`…_Copy` save) is not recorded: it adds bloat, and the original row already covers it.

## Reuse hazards

A row is a lead, not proof. Before reusing one, reopen it and check it is what the case needs:

- **A capability tag is not a type.** `capabilities: ["cube"]` on a report row can mean "sourced from a cube" or a
  mis-recorded Intelligent Cube, which cannot be opened as a report. `scan` takes `object_type` from the browser's
  type label (`cube`/`intelligent cube` → `cube`), but `record` stores whatever it is given.
- **`project` can be null** (and the top-level `env.project` is not true of every row). Save As is project-scoped:
  a copy of an object from another project cannot reach the run's folder in Tutorial. Confirm the project first.
- **`folder_path: null` rows** cannot be found by path: find them with Global Search by name and confirm the
  `object_id`.

Oracles for report versus cube: `GET /api/model/reports/<id>` returns `sourceType` (for example
`custom_sql_free_form`) and `subType: "report_grid"`; Global Search lists a report under Reports and a cube under
Data. `GET /api/objects/<id>?type=3` is **not** an oracle: cubes are object type 3 too, so it returns 200 for both.

## Grid layout (`grid`, optional)

A report row may carry `grid`, the recorded layout, so the next plan or run can judge fitness without a scan or
an open:

```json
"grid": {
  "page_by": [{ "name": "Year", "kind": "attribute" }],
  "rows": [{ "name": "Age Groups", "kind": "custom-group" }, { "kind": "object-prompt", "members": ["Category", "Subcategory"] }],
  "columns": [{ "name": "Cost", "kind": "metric" }, { "name": "DMCost2", "kind": "derived-metric" }],
  "report_objects": [{ "name": "Region", "kind": "attribute" }],
  "subtotals": true, "source": "owner", "recorded_at": "2026-12-01"
}
```

- Zones: `page_by`, `rows`, `columns`, `report_objects` (in the report but not on the grid). An absent zone is
  *not recorded*; `[]` is recorded as empty.
- Unit `kind`: `attribute`, `metric`, `derived-metric`, `custom-group`, `consolidation`, `hierarchy`,
  `object-prompt` (named by `members`, the objects it lists), `derived-element`, `other`. Each unit needs a
  `name` or a non-empty `members` list.
- `subtotals` (boolean), `source` (`owner`, `run`, `scan`), `recorded_at`: optional.
- Every write validates it (`lib/gridLayout.mjs` `gridProblems`); a malformed grid fails with
  `INVENTORY_OBJECT_INVALID` naming the problem. To add or correct it, `query` the row, add `grid`, and `record`
  the whole row back so its other fields are kept.
- Pure readers for other skills: `gridSearchTerms(grid)` (the ranked terms) and `hasGridKind(grid, kind)`.
- A recorded grid is what the owner or a run saw on `recorded_at`; a run still reopens the object before using it.

## Report content (`record-content`)

Whenever a run or a plan opens a report (to verify a fixture, or as a case's source object), record what it holds,
so the row's `grid` matches the report as last seen. Capture the definition response the app fetches anyway; do
not make a REST call:

```bash
# Library report editor or consumption: wait for the definition while the page (re)loads, save it as JSON.
playwright-cli run-code "async page => { const [r] = await Promise.all([page.waitForResponse(r => r.ok() && /\/api\/(v2\/reports|model\/reports)\/[0-9A-F]{32}(\/instances[^/]*)?(\?|$)/.test(r.url())), page.reload()]); return await r.text(); }" > <runDir>/evidence/<name>.definition.json
bash skills/strategy-object-inventory/scripts/run.sh record-content --env-id <env> --definition <runDir>/evidence/<name>.definition.json --name RPT_<name> --folder '<folder path>'
```

`lib/reportContent.mjs` reads both shapes: `GET /api/v2/reports/{id}` and its instances (`definition.grid` rows,
columns, page-by, and `definition.availableObjects` for Report Objects) and `GET /api/model/reports/{id}`
(`viewTemplate` layout, `dataSource.dataTemplate` for every report object; units that carry only an id take their
name from it). Metric elements with a derived subtype become `derived-metric`, dimensions `hierarchy`, object
prompts `object-prompt`, unknown types `other`; units without a name are dropped. The grid is stamped
`source: run` with today's `recorded_at`. If the captured body has no layout, fall back to recording `grid` by
hand with `record`.

## Consumers

- `strategy-test` — Topic-Map line so scenario executors resolve "an existing X" to a concrete object.
- `qa-test-plan` and `qa-test-run` — read `grid` to choose and verify reusable fixtures; name new reports and dashboards `RPT_`/`DSH_`; call `record-content` whenever they open a report.
- `customer-defect-analysis` — `object-selection.mjs` matches keywords over the same corpus, `grid` included.
