# Sharded Object Inventory Design

**Date:** 2026-07-20
**Status:** Approved design, pending implementation planning

## Problem

The committed object inventory for `tec-l-1183620` is a single
`environments/tec-l-1183620/inventory.json` file containing environment metadata, scan
configuration, and 253 reusable MicroStrategy objects. It is already 164,773 bytes and 4,568
lines. Every scan or object-record operation rewrites that whole file, making reviews noisy and
increasing merge-conflict risk as the inventory grows.

The inventory must be split into focused files organized by object category while preserving the
existing logical API used by `strategy-object-inventory`, `qa-browser-test`,
`qa-plan-orchestrator`, and `strategy-test`. The monolithic source must remain available only as an
archive after the cutover.

## Current State

The active store has this shape:

```text
environments/tec-l-1183620/
└── inventory.json
```

Its 253 objects currently comprise:

| Object type | Count |
|---|---:|
| `report` | 126 |
| `dashboard` | 84 |
| `document` | 10 |
| `prompt` | 27 |
| `filter` | 3 |
| `theme` | 3 |
| `user` | 0 |

`skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs` is the central filesystem
boundary. The CLI and verb layer use its `loadInventory`/`saveInventory` API. Production consumers
query or record through the verb layer rather than reading the file directly. A few integration
tests create, read, or assert the monolithic path directly.

The current in-memory contract is:

```javascript
{
  env,
  scan_roots,
  last_scanned_at,
  objects,
}
```

Pure merge, query, scan-parser, and result-conversion logic operates on that aggregate contract.

## Decisions

### 1. Use a directory of five object shards plus metadata

The active v2 layout is:

```text
environments/<env-id>/
├── inventory/
│   ├── metadata.json
│   ├── report.json
│   ├── dashboard.json
│   ├── document.json
│   ├── user.json
│   └── others.json
└── archive/
    └── inventory-v1-monolithic-2026-07-20.json
```

Filenames are singular because each names one inventory category. All six active files are always
present, including an empty `user.json`, so callers and reviewers see a stable layout.

### 2. Keep storage details behind `inventoryStore.mjs`

Callers continue to consume and produce the aggregate in-memory inventory. They do not select,
read, concatenate, or write shards themselves. `loadInventory` assembles the aggregate;
`saveInventory` partitions it. This preserves the existing dependency direction:

```text
qa-plan-orchestrator ─┐
qa-browser-test ──────┼─> verbs.mjs ─> inventoryStore.mjs ─> inventory/*.json
inventory CLI ────────┘
strategy-test ───────────> inventory CLI query
```

The pure merge and query cores remain unaware of the physical layout.

### 3. Use an explicit, total category router

The storage category is derived only from `object_type`:

| `object_type` | Shard |
|---|---|
| `report` | `report.json` |
| `dashboard` | `dashboard.json` |
| `document` | `document.json` |
| `user` | `user.json` |
| Any other, empty, or missing value | `others.json` |

The catch-all rule is deliberate. Current `prompt`, `filter`, and `theme` objects go to
`others.json`; future object types remain readable and writable without a schema migration. A new
dedicated shard requires an explicit future design change.

### 4. Hard cutover; no legacy fallback or dual-write

The v1 file is not a runtime input after migration. The loader does not inspect `archive/`, and it
does not fall back to an `inventory.json` found beside the v2 directory. The final repository state
has one active representation and one immutable source archive.

The three tiers are implemented and verified in order within one change set:

1. Generate and validate the v2 files while v1 still exists as migration input.
2. Switch callees, callers, tests, and documentation to v2.
3. Move v1 into `archive/` and enforce that it is ignored at runtime.

There is no deployed state in which writers update both formats.

### 5. Preserve logical behavior, not the monolith's incidental array interleaving

Within each shard, migration preserves the relative order from v1. `loadInventory` concatenates
shards in the documented order `report`, `dashboard`, `document`, `user`, `others`. Object fields
are not modified or supplemented with storage-only ordering fields.

Keyword queries already rank matches deterministically by score and name. Type-filtered queries
read a single logical category after assembly. Feature-only and unfiltered queries may expose the
new documented category order instead of the monolith's historical append order. No API promises
the append order, and persisting a parallel global-order index would recreate the bloat and
synchronization problem this refactor is intended to remove.

Regression tests must prove that the complete result sets are equivalent when queried with a
non-truncating limit. Existing caller limits and category priority must remain explicit and
deterministic; tests cover the features whose current inventories exceed the default limit.

## V2 Data Model

### `metadata.json`

```json
{
  "schema_version": 2,
  "env": {
    "id": "tec-l-1183620",
    "project": "MicroStrategy Tutorial"
  },
  "scan_roots": [],
  "last_scanned_at": "2026-07-17T05:09:18.696Z",
  "shards": {
    "report": {
      "file": "report.json",
      "count": 126,
      "sha256": "deb7926194ddf13fc57e6f1d6d123eab866558bf2f1c488149b38b7cb9f6c157"
    },
    "dashboard": {
      "file": "dashboard.json",
      "count": 84,
      "sha256": "424d82230668b8bf0f04c5a002c8f3b0a87c22da9633b8a49d16f93838a5903b"
    },
    "document": {
      "file": "document.json",
      "count": 10,
      "sha256": "2371f82c9ab9143b2c36c27643dd407daecb84c79d73dda35fedc342f77b4b44"
    },
    "user": {
      "file": "user.json",
      "count": 0,
      "sha256": "4210ef6a346dd8e2b9bab0320da91d41773e02dc6d7194eb1bccef362118787c"
    },
    "others": {
      "file": "others.json",
      "count": 33,
      "sha256": "a6fd38ede576866fc41c057f94735ffc2cfda17210ee1822c69ca4f031e19501"
    }
  },
  "total_objects": 253
}
```

`env`, `scan_roots`, and `last_scanned_at` retain their v1 values. `schema_version`, shard counts,
SHA-256 digests of the exact UTF-8 shard bytes, and `total_objects` make the physical contract
explicit and allow the loader to reject incomplete or stale multi-file writes. The example digests
are the calculated values for the approved migration format and current v1 source.

### Category files

Each category file uses the same envelope:

```json
{
  "schema_version": 2,
  "category": "report",
  "objects": []
}
```

`category` must agree with the metadata key and filename. Every object in a dedicated shard must
route back to that category. Every object in `others.json` must route to `others`. Category files
contain no duplicated environment metadata.

## Components and Interfaces

### Pure layout functions

A focused module under `skills/strategy-object-inventory/scripts/lib/` owns layout rules without
performing I/O. It provides:

- The ordered category list and filename mapping.
- `categoryForObjectType(objectType) -> category`.
- `partitionObjects(objects) -> Record<category, object[]>` without mutating input.
- `assembleObjects(shards) -> object[]` in documented category order.
- Validation of category membership, byte digests, counts, and total object count.

The module is independently understandable and unit-testable. Query and merge logic do not import
it.

### Inventory store

`inventoryStore.mjs` remains the only storage boundary and provides:

- `inventoryDirectory(repoRoot, envId)`.
- A helper returning the metadata and category paths.
- `emptyInventory(env)` with the existing aggregate shape.
- `loadInventory(repoRoot, envId, seed)` returning the aggregate shape.
- `saveInventory(repoRoot, envId, inventory)` accepting the aggregate shape.

If the active `inventory/` directory does not exist, `loadInventory` returns a deep clone of the
seed, preserving the current missing-store behavior. If the directory exists but metadata or a
declared shard is missing, malformed, inconsistent, or miscategorized, loading throws a specific
store-validation error. A partial store must never masquerade as an empty inventory.

### Write transaction and locking

The existing environment-level advisory lock remains the writer-serialization boundary. Every
read-modify-write path, including CLI `scan`, must hold it.

`saveInventory` serializes every file to a sibling temporary path first. Only after all temporary
files are written and parsed successfully does it promote category files, followed by
`metadata.json` as the commit marker. The metadata counts and byte digests allow readers to detect
a partial promotion even when a rewritten shard happens to retain the same object count. Temporary
files are never read as active shards.

The design does not introduce generation directories or a database-like journal. Inventory writes
are local, infrequent, and already protected by an advisory lock; staged promotion plus strict
validation is proportionate to the risk.

## Three-Tier Migration

### Tier 1: Migrate the monolith into shards

1. Add failing tests for routing, partitioning, assembly, and v2 storage round trips.
2. Implement the pure layout module and shard-aware store.
3. Generate `metadata.json` and all five category files from
   `environments/tec-l-1183620/inventory.json`.
4. Validate the migration before changing the active readers:
   - 253 objects before and after.
   - Counts are `126/84/10/0/33`.
   - `others.json` contains 27 prompts, 3 filters, and 3 themes.
   - No duplicate or missing case-insensitive `(folder_path, name)` merge keys.
   - Every original object is deeply equal to exactly one v2 object.
   - Environment metadata, scan roots, and scan timestamp are unchanged.

The migration utility is deterministic and testable. Running it twice against the same source
must produce byte-identical v2 JSON.

### Tier 2: Migrate callees and callers

The callee changes are concentrated in the inventory skill:

| Component | Required change |
|---|---|
| `inventoryStore.mjs` | Replace single-file path/read/write with v2 assembly and partitioning. |
| `verbs.mjs` | Keep aggregate contracts; use the v2 store and the same environment lock. |
| `cli.mjs` | Route `scan` through the locked read-modify-write path. CLI flags and output stay compatible. |
| `inventoryLock.mjs` | Continue locking the environment directory; update comments/tests that name the v1 file. |

Production callers already use `queryVerb` or `recordVerb`, so they remain storage-agnostic. Their
integration tests still have to prove the complete caller-to-store path:

| Caller | Verification/change |
|---|---|
| `qa-plan-orchestrator` Phase 7 | Replace direct monolithic test fixtures with v2 fixtures; confirm feature and keyword reuse matches. |
| `qa-browser-test` Stage 2 | Confirm v2 queries still seed existing objects. |
| `qa-browser-test` Stage 5 | Replace direct `inventory.json` assertions with v2 shard assertions; confirm new records land in the routed file. |
| `strategy-test` | Update the documented store location; its CLI query contract is unchanged. |

Direct filesystem assumptions in tests, comments, skill docs, workflow diagrams, `CONTEXT.md`, and
ADR 0009 are updated from `environments/<env-id>/inventory.json` to
`environments/<env-id>/inventory/`.

### Tier 3: Archive v1 and enforce the cutover

After targeted caller tests and the full suite pass, move the original file without changing its
contents:

```text
environments/tec-l-1183620/inventory.json
  -> environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json
```

Then verify:

- The active environment directory has no root-level `inventory.json`.
- The archive is byte-identical to the migration source.
- A repository containing only the archived v1 file is treated as having no active inventory.
- A root-level legacy file is also ignored, proving there is no hidden fallback.
- No active source or test references the old path.
- Historical docs may retain old paths only when explicitly labeled as v1 or superseded.

## Error Handling

- Missing active `inventory/` directory: return the supplied empty seed.
- Existing directory with missing `metadata.json`: throw a validation error.
- Unsupported `schema_version`: throw a validation error naming the version.
- Missing, malformed, or wrongly categorized shard: throw a validation error naming the shard.
- Metadata count or total mismatch: throw a validation error; never silently drop objects.
- Unknown object type during writes: route to `others`, not an error.
- Best-effort consumer reads: existing consumer-level catches continue degrading to no matches and
  logging their current warning breadcrumb.
- Direct CLI query/scan/record: surface the validation error and exit non-zero.
- Stage-5 record hook: preserve its non-fatal `{ recorded: false, reason }` behavior.

## Testing Strategy

All implementation follows red-green-refactor.

### Pure unit tests

- Every dedicated type routes correctly.
- `prompt`, `filter`, `theme`, unknown, empty, and missing types route to `others`.
- Partitioning and assembly do not mutate their inputs.
- Relative order within each category is preserved.
- Empty categories are emitted.
- Category/digest/count/total validation rejects inconsistent inputs.

### Storage boundary tests with real temporary directories

- Exact v2 paths and stable filenames.
- Missing-store seed behavior and deep-clone behavior.
- Aggregate round trip across all categories with trailing newlines.
- Missing/malformed metadata and shards.
- Category mismatch and count mismatch.
- Temporary files are not loaded.
- Repeated deterministic save produces identical files.

### Verb and CLI tests

- `record` writes reports, dashboards, documents, users, and unknown types to the correct shards.
- Re-record remains idempotent.
- A type refresh moves an existing merge-key entry to the newly routed shard without duplication.
- `sync-run` can populate more than one shard.
- `scan` updates multiple shards while holding the writer lock.
- Query filters and keyword ranking operate on the assembled aggregate.

### Consumer integration tests

- `qa-plan-orchestrator` reads a v2 fixture and emits the inventory seed block.
- `qa-browser-test` Stage 2 reads v2 and selects feature and env-wide matches.
- `qa-browser-test` Stage 5 records to the expected shard and derives feature tags.
- Missing v2 inventory remains a non-fatal no-op for best-effort consumers.
- Archived-only and legacy-root-only repositories do not activate v1 data.

### Migration and regression gates

- Deep object-set equivalence between the archived v1 source and assembled v2 data.
- Exact counts for the real `tec-l-1183620` inventory.
- Representative queries for `BCIN-8324`, `BCIN-8337`, and `BCED-4945`, which exercise mixed
  categories and limits.
- Targeted inventory, `qa-browser-test`, and `qa-plan-orchestrator` suites.
- Repository-wide `npm test` and applicable Bash tests.
- Repository search for stale active `inventory.json` assumptions.

## Documentation Changes

Update:

- `skills/strategy-object-inventory/SKILL.md`.
- `skills/qa-plan-orchestrator/SKILL.md` and its workflow diagram.
- `skills/qa-browser-test/SKILL.md` and its workflow diagram.
- `skills/strategy-test/SKILL.md` where it describes inventory lookup.
- `CONTEXT.md` object-inventory glossary.
- ADR 0009 with a dated v2 amendment; do not rewrite its v1 historical rationale.
- `CHANGELOG.md` with the data-layout migration and archive path.

Historical plans and reports are not bulk-edited. They remain evidence of the v1 design unless an
unqualified path would mislead an active workflow.

## Non-Goals

- No new inventory categories beyond report, dashboard, document, user, and others.
- No cross-environment aggregation.
- No REST or browser-scan redesign.
- No stale-object pruning.
- No changes to matching, merge-key, feature-tag, or capability semantics.
- No change to public CLI verbs or flags.
- No legacy runtime fallback, dual-write period, or automatic archive import.
- No database, generation journal, or general-purpose migration framework.

## Acceptance Criteria

1. The active `tec-l-1183620` store uses `inventory/metadata.json` plus the five required category
   files and contains all 253 original objects exactly once.
2. Category counts are report 126, dashboard 84, document 10, user 0, and others 33.
3. All production callers operate through the v2 store without selecting files themselves.
4. Record, scan, sync-run, query, Stage-2 reuse, Stage-5 sync, and Phase-7 reuse retain their logical
   behavior.
5. Missing stores remain safe; partial or malformed v2 stores fail visibly rather than appearing
   empty.
6. The original monolith is preserved byte-for-byte at the documented archive path and is never
   loaded at runtime.
7. Targeted suites, applicable Bash tests, and `npm test` pass.
8. Active code, tests, and current documentation contain no stale dependency on the v1 path.
