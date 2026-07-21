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

### 2. Keep storage details behind the inventory repository boundary

Callers continue to consume and produce the aggregate in-memory inventory. They do not select,
read, concatenate, or write shards themselves. The locked repository assembles and partitions the
aggregate through the low-level store. This preserves the dependency direction:

```text
qa-plan-orchestrator ─┐
qa-browser-test ──────┼─> verbs.mjs ─> inventoryRepository.mjs
inventory CLI ────────┘
                                      │
                                      ├─> inventoryLock.mjs
                                      └─> inventoryStore.mjs ─> inventory/*.json
strategy-test ─────────────> inventory CLI query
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

### 5. Preserve global object order and top-N query behavior

Shard assembly must reproduce the monolith's global object order exactly. This is observable
behavior because feature-only and unfiltered queries apply `limit` without re-ranking. For example,
`BCIN-8324` currently has 35 matches while inventory consumers cap candidates at 30; category-first
assembly would change which five objects are excluded.

Each shard stores collision-free entries shaped as `{ position, object }`, where `position` is the
object's zero-based position in the aggregate array and `object` is the original value without
added fields. The loader validates that positions are non-negative, unique, and contiguous across
all shards, sorts entries by position, and returns their object values to callers. The writer
assigns fresh positions from the aggregate array it receives. Callers and pure merge/query code
never see the entry envelope.

This adds one small integer per object instead of a second global index of long merge keys. It
preserves existing limited-query membership and ordering while keeping objects categorized into
reviewable files. Regression tests compare both complete results and the exact default-limited
results for mixed-category features.

## V2 Data Model

### `metadata.json`

```json
{
  "schema_version": 2,
  "env": {
    "id": "tec-l-1183620",
    "project": "MicroStrategy Tutorial"
  },
  "scan_roots": [
    {
      "path": "Shared Reports",
      "folder_id": "D3C7D461F69C4610AA6BAA5EF51F4125",
      "recursive": false
    },
    {
      "path": "Shared Reports/BCDA-8653",
      "folder_id": "C5CEB0340C449A82874A928F6D87751B",
      "recursive": true
    },
    {
      "path": "Shared Reports/BCDA-9155",
      "folder_id": "BAF832965C447F5F2E5924B37EF067FF",
      "recursive": true
    },
    {
      "path": "Shared Reports/BCED-4819",
      "folder_id": "25F9E0ABF8449695617D37A6ED13AFC2",
      "recursive": true
    },
    {
      "path": "Shared Reports/BCED-4945",
      "folder_id": "1145080755414299270C769E909601DE",
      "recursive": true
    },
    {
      "path": "Shared Reports/BCIN-7624",
      "folder_id": "9FCB7F44D54D7F2881302BB607E7E083",
      "recursive": true
    },
    {
      "path": "Shared Reports/02_Users/bxu",
      "folder_id": "BDD8B54E6C4EB92E09FDF9B53143C8A9",
      "recursive": true
    },
    {
      "path": "Shared Reports/02_Users/xuyin",
      "folder_id": "0805717A4A4C224D9269C6B77C9D3436",
      "recursive": true
    }
  ],
  "last_scanned_at": "2026-07-17T05:09:18.696Z",
  "shards": {
    "report": {
      "file": "report.json",
      "count": 126,
      "sha256": "2606f090e6bdad2dbde34c0e90bcd2af0a8a29f36663e00f3a28b31dd2b7b3c7"
    },
    "dashboard": {
      "file": "dashboard.json",
      "count": 84,
      "sha256": "2316b2b67f6ab7ce6d83c5f4786dcab6661138d68f5fa1986fddc122089aa563"
    },
    "document": {
      "file": "document.json",
      "count": 10,
      "sha256": "e2854dc88fde570256501f8082a5df499caec6c7656222c43dbe0dfa6126f8d7"
    },
    "user": {
      "file": "user.json",
      "count": 0,
      "sha256": "a08818b7adcee7de2626b8212c9a40c0bbe3ad85d7dded44a88a8825492d5d5b"
    },
    "others": {
      "file": "others.json",
      "count": 33,
      "sha256": "cf0393d43aa201bc4e13af2428882719c9f55347a4a12063c92c94117bad8dad"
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

Each category file uses the same envelope. The storage entry wraps, but does not modify, the source
object:

```json
{
  "schema_version": 2,
  "category": "report",
  "entries": [
    {
      "position": 0,
      "object": {
        "name": "Example report",
        "object_type": "report"
      }
    }
  ]
}
```

`category` must agree with the metadata key and filename. Every object in a dedicated shard must
route back to that category. Every object in `others.json` must route to `others`. Category files
contain no duplicated environment metadata. Across all files, `position` values must be exactly
the integer range `0..total_objects-1` with no gaps or duplicates. Each entry must contain exactly
the keys `position` and `object`, preventing ambiguous storage metadata.

### Canonical JSON and exact validation

All active files are UTF-8 encoded as `JSON.stringify(value, null, 2) + "\n"`. Builders insert
envelope properties in the order shown by the schema and retain each source object's existing
property order. Digests are calculated over those exact bytes.

`metadata.shards` must contain exactly the five keys `report`, `dashboard`, `document`, `user`, and
`others`. Every `file` value must equal the fixed filename mapping; absolute paths, `..`, path
separators, aliases, missing keys, and extra keys are invalid. The active directory must contain
exactly `metadata.json` and those five JSON shards. Dotfiles such as `.DS_Store` are ignored; every
other unexpected file or directory, regardless of extension, is rejected. This contract prevents
metadata from silently activating an unreviewed shard or external path.

## Components and Interfaces

### Pure layout functions

A focused module under `skills/strategy-object-inventory/scripts/lib/` owns layout rules without
performing I/O. It provides:

- The ordered category list and filename mapping.
- `categoryForObjectType(objectType) -> category`.
- `partitionObjects(objects) -> Record<category, inventoryEntry[]>`, adding entry envelopes without
  mutating input.
- `assembleObjects(shards) -> object[]`, validating entries and restoring global order.
- Validation of exact shard keys/files, category membership, positions, byte digests, counts, and
  total object count.

The module is independently understandable and unit-testable. Query and merge logic do not import
it.

### Inventory store

`inventoryStore.mjs` remains the low-level storage boundary and provides:

- `inventoryDirectory(repoRoot, envId)`.
- A helper returning the metadata and category paths.
- `emptyInventory(env)` with the existing aggregate shape.
- An unlocked snapshot reader returning the aggregate shape.
- An unlocked staged-directory writer accepting the aggregate shape.
- Validation and recovery primitives used only while the environment lock is held.

An `inventoryRepository.mjs` orchestration boundary combines the store with
`inventoryLock.mjs`. It is the only API used by verbs and the CLI:

- `readInventory(repoRoot, envId, seed) -> aggregate`, under the environment lock.
- `updateInventory(repoRoot, envId, seed, transform) -> aggregate`, performing locked
  recover-read-transform-save.
- `initializeInventory(repoRoot, envId, desired) -> { created, identical }`, performing a locked
  recover-and-conditional-create for the migration utility. A missing store is created. A valid
  store whose canonical six files are byte-identical to `desired` returns
  `{ created: false, identical: true }` without writing. Any different valid store throws
  `INVENTORY_ALREADY_EXISTS` and remains untouched.

If the active `inventory/` directory does not exist and no rollback directory exists,
`readInventory` returns a deep clone of the seed, preserving the current missing-store behavior.
If the directory exists but metadata or a declared shard is missing, malformed, inconsistent, or
miscategorized, recovery runs before a validation error can escape. A partial store must never
masquerade as an empty inventory.

### Write transaction, reader serialization, and crash recovery

The existing environment-level advisory lock remains outside the active inventory directory and
serializes every production read and write. `queryVerb`, `recordVerb`, `syncRunVerb`, and the final
merge/save phase of CLI `scan` use `inventoryRepository`; no production caller invokes the unlocked
store primitives. Tests may call them directly only to exercise the I/O boundary without
concurrency.

The writer builds and validates a complete sibling staging directory named from the current
process and a collision-resistant suffix. Recovery has already removed or restored any prior
rollback state before promotion begins. With the lock held, promotion is:

1. Rename the valid active `inventory/` directory to the fixed sibling `.inventory-rollback/`.
2. Rename the validated staging directory to `inventory/`.
3. Read and validate the promoted active directory.
4. Remove `.inventory-rollback/` only after step 3 succeeds.

For a previously missing inventory, step 1 is skipped and the validated staging directory is
renamed directly to `inventory/`.

Readers cannot observe the two-rename gap because they take the same lock. At the start of every
locked repository operation, recovery evaluates the active and rollback directories using the
complete state table below. “Quarantine” means rename to the collision-resistant sibling
`.inventory-invalid-<role>-<timestamp>-<pid>/`; quarantined evidence is retained.

| Active | Rollback | Recovery result |
|---|---|---|
| valid | missing | Proceed with active. |
| valid | valid | Active wins; remove the stale valid rollback; proceed. |
| valid | invalid | Quarantine invalid rollback; proceed with active. |
| missing | valid | Rename rollback to active, validate, and proceed. |
| invalid | valid | Quarantine invalid active; rename rollback to active, validate, and proceed. |
| missing | missing | Report `missing` to the repository operation; reads return the seed, initialization creates v2. |
| invalid | missing | Rethrow the active store's specific validation error unchanged. |
| missing | invalid | Throw `INVENTORY_RECOVERY_FAILED` with the rollback validation error in `rollbackCause`; retain rollback evidence. |
| invalid | invalid | Throw `INVENTORY_RECOVERY_FAILED` with active error in `cause` and rollback error in `rollbackCause`; retain both. |

After active/rollback resolution succeeds, the lock holder removes every sibling directory whose
basename matches the repository-generated `.inventory-staging-*` pattern. Because the environment
lock is held, no such directory can belong to a live writer; these are abandoned pre-promotion
artifacts. User-named directories that do not match the exact pattern are untouched.

Fault-injection tests cover a crash after each rename and before rollback cleanup. This design uses
one temporary full copy and one short-lived rollback copy during a write, but leaves only the six
stable active files at rest. It avoids generation-file churn in git while guaranteeing that the
next locked access restores a valid snapshot after interruption.

### CLI scan lock scope

The browser scan runs without the inventory lock. After raw rows are collected and parsed, CLI
`scan` calls `updateInventory`, which acquires the lock, recovers if necessary, reloads the latest
aggregate, merges the parsed rows, and writes the result. It never merges against the pre-scan
snapshot. This avoids holding a lock across a long browser operation, stays compatible with the
30-second stale-lock policy, and prevents records written during the scan from being lost.

## Three-Tier Migration

### Tier 1: Migrate the monolith into shards

1. Add failing tests for routing, partitioning, assembly, and v2 storage round trips.
2. Implement the pure layout module, `inventoryStoreV2.mjs`, and the final
   `inventoryRepository.mjs`. During Tier 1, the repository imports `inventoryStoreV2.mjs`
   directly, while production verbs continue importing the v1 `inventoryStore.mjs`. This names and
   isolates the temporary boundary: v2 migration/recovery is complete and testable without
   switching production callers yet.
3. Add the one-purpose migration utility
   `skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs` with this interface:

   ```text
   node skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs \
     --env-id <env-id> [--source <absolute-or-repo-relative-v1-path>]
   ```

   `--source` defaults to `environments/<env-id>/inventory.json`. The utility reads one v1 source,
   builds the desired aggregate and passes it to `initializeInventory` under the environment lock.
   If an identical valid v2 store already exists, it exits successfully without rewriting any file.
   If a different active v2 store exists, it receives `INVENTORY_ALREADY_EXISTS`, refuses to
   overwrite, and exits non-zero. There is no `--force` flag.
4. Generate `metadata.json` and all five category files from
   `environments/tec-l-1183620/inventory.json`.
5. Validate the migration before changing the active readers:
   - 253 objects before and after.
   - Counts are `126/84/10/0/33`.
   - `others.json` contains 27 prompts, 3 filters, and 3 themes.
   - No duplicate or missing case-insensitive `(folder_path, name)` merge keys.
   - Every original object is deeply equal to exactly one v2 object.
   - Environment metadata, scan roots, and scan timestamp are unchanged.

The migration utility is retained as a narrow, tested v1-to-v2 tool for other environment stores.
After Tier 3, migrating the archived `tec-l-1183620` source requires explicitly passing its archive
path; the archive is never inferred. Running the utility twice against the same source must produce
byte-identical v2 JSON and the second run must be a no-op.

### Tier 2: Migrate callees and callers

The callee changes are concentrated in the inventory skill:

| Component | Required change |
|---|---|
| `inventoryStore.mjs` | Remove the v1 implementation, rename tested `inventoryStoreV2.mjs` to this final path, and update the repository import. No `inventoryStoreV2.mjs` remains afterward. |
| `inventoryRepository.mjs` | Already tested in Tier 1; becomes the production locked read/update, directory-promotion, and crash-recovery boundary. |
| `verbs.mjs` | Keep aggregate contracts; use the locked v2 repository. |
| `cli.mjs` | Run browser capture unlocked, then reload/merge/save through `updateInventory`. CLI flags and output stay compatible. |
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
- The archive SHA-256 is
  `670419e449770125a645f5ecb7e777144b31492b175848f03384d170efde9020`.
- A repository containing only the archived v1 file is treated as having no active inventory.
- A root-level legacy file is also ignored, proving there is no hidden fallback.
- No active source or test references the old path.
- Historical docs may retain old paths only when explicitly labeled as v1 or superseded.

## Error Handling

Store failures use `InventoryStoreError`, carrying stable `code`, `envId`, `path`, and optional
`category` properties. Codes are:

- `INVENTORY_SCHEMA_UNSUPPORTED` for a non-v2 active schema.
- `INVENTORY_LAYOUT_INVALID` for missing/extra keys, unsafe filenames, unexpected files/directories, or
  invalid global positions.
- `INVENTORY_SHARD_MISSING` for a declared file that does not exist.
- `INVENTORY_SHARD_INVALID` for malformed JSON, category mismatch, count mismatch, or digest
  mismatch.
- `INVENTORY_RECOVERY_FAILED` when a rollback exists but is also invalid, or when a filesystem
  operation needed to restore a valid rollback fails.
- `INVENTORY_ALREADY_EXISTS` when conditional initialization finds a valid active store whose
  canonical bytes differ from the desired migration output.
- `INVENTORY_REBUILD_BLOCKED` when `rebuild` — the one path that skips recovery — finds a valid
  `.inventory-rollback` left over from an interrupted write. That rollback is a complete store and
  is the copy recovery restores, so rebuilding over it would discard intact data. Any other verb
  runs recovery and resolves the state; rebuild refuses instead of choosing for the operator. An
  *invalid* leftover rollback is not blocking: it is quarantined as `.inventory-invalid-rollback-*`
  and the rebuild proceeds.
- `INVENTORY_ACCESS_FAILED` when a directory-existence check (the read fast path's environment
  check, or a `classifyDirectory` call feeding the recovery matrix) hits a `stat()` failure that is
  not genuine absence. Genuine absence is `ENOENT` or `ENOTDIR` (an ancestor path component isn't a
  directory, so the path can never resolve to one) — both collapse to `false`/`missing`. Anything
  else — `EACCES`, `EIO`, ... — is a real fault and must not be read as "no inventory yet"; it
  throws this code naming the offending `path`, with the underlying error as `cause`. It does not
  reuse `INVENTORY_RECOVERY_FAILED` because that code is scoped to a failed rollback *restore* (and
  to the `invalid:invalid` terminal state) and is asserted on via `cause`/`rollbackCause` shapes
  that a bare classification fault — which precedes any active/rollback determination — cannot
  populate.

Error precedence is explicit:

- Invalid active state with no rollback: rethrow its specific schema/layout/shard error unchanged,
  with `recoveryAttempted: false`.
- Invalid or missing active state with a valid rollback: recover and return successfully.
- Valid active state with an invalid rollback: quarantine the rollback and return active
  successfully.
- Missing active state with an invalid rollback: throw `INVENTORY_RECOVERY_FAILED` with the rollback
  validation error in `rollbackCause`.
- Invalid active state with an invalid rollback: throw `INVENTORY_RECOVERY_FAILED` with the active
  validation error in `cause` and the rollback validation error in `rollbackCause`.
- Valid rollback whose rename/restore fails: throw `INVENTORY_RECOVERY_FAILED` with the filesystem
  error in `cause`.

Thus repository callers normally retain actionable validation codes; the recovery wrapper is used
only when attempted recovery itself cannot yield a valid snapshot.

- Missing active `inventory/` and rollback directories: return the supplied empty seed.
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
- Global order is restored exactly and entry envelopes never leak to callers.
- Duplicate, gapped, negative, and non-integer positions are rejected.
- Empty categories are emitted.
- Exact shard-key/file and category/digest/count/total validation rejects inconsistent inputs.

### Storage boundary tests with real temporary directories

- Exact v2 paths and stable filenames.
- Missing-store seed behavior and deep-clone behavior.
- Aggregate round trip across all categories with trailing newlines.
- Missing/malformed metadata and shards.
- Category mismatch and count mismatch.
- Unexpected non-dot files or directories are rejected; dotfiles are ignored.
- Temporary files are not loaded.
- Repeated deterministic save produces identical files.
- Fault injection after active-to-rollback rename, staging-to-active rename, validation, and before
  rollback cleanup; the next locked access restores or retains a valid snapshot.
- Table-driven recovery coverage for all nine active/rollback validity combinations, including
  quarantine paths and retained causes.
- Abandoned `.inventory-staging-*` directories are cleaned only after a valid snapshot is selected.
- Conditional initialization creates a missing store, preserves a different valid store while
  returning `INVENTORY_ALREADY_EXISTS`, and performs no writes for an identical store; the
  identical case asserts unchanged bytes and modification times for all six files.

### Verb and CLI tests

- `record` writes reports, dashboards, documents, users, and unknown types to the correct shards.
- Re-record remains idempotent.
- A type refresh moves an existing merge-key entry to the newly routed shard without duplication.
- `sync-run` can populate more than one shard.
- `scan` performs browser capture unlocked, then reloads, merges, and updates multiple shards while
  holding the writer lock.
- Query filters and keyword ranking operate on the assembled aggregate.

### Consumer integration tests

- `qa-plan-orchestrator` reads a v2 fixture and emits the inventory seed block.
- `qa-browser-test` Stage 2 reads v2 and selects feature and env-wide matches.
- `qa-browser-test` Stage 5 records to the expected shard and derives feature tags.
- Missing v2 inventory remains a non-fatal no-op for best-effort consumers.
- Archived-only and legacy-root-only repositories do not activate v1 data.

### Migration and regression gates

- Deep ordered-array equivalence between the archived v1 source and assembled v2 data.
- Exact counts for the real `tec-l-1183620` inventory.
- Representative queries for `BCIN-8324`, `BCIN-8337`, and `BCED-4945`, which exercise mixed
  categories and limits; assert exact default-limited membership and order before versus after.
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
- No change to query result membership or ordering, including truncated results.
- No change to public CLI verbs or flags.
- No legacy runtime fallback, dual-write period, or automatic archive import.
- No database, generation journal, or general-purpose migration framework.

## Acceptance Criteria

1. The active `tec-l-1183620` store uses `inventory/metadata.json` plus the five required category
   files and contains all 253 original objects exactly once.
2. Category counts are report 126, dashboard 84, document 10, user 0, and others 33.
3. All production callers operate through the v2 store without selecting files themselves.
4. Record, scan, sync-run, query, Stage-2 reuse, Stage-5 sync, and Phase-7 reuse retain their logical
   behavior, including exact limited-query membership and ordering.
5. Missing stores remain safe; partial or malformed v2 stores fail visibly rather than appearing
   empty.
6. The original monolith is preserved byte-for-byte at the documented archive path and is never
   loaded at runtime.
7. Targeted suites, applicable Bash tests, and `npm test` pass.
8. Active code, tests, and current documentation contain no stale dependency on the v1 path.
