# Sharded Object Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the monolithic environment inventory with five type-based shards plus metadata, migrate every caller to the v2 repository boundary, and retain the original JSON as an audit-only archive.

**Architecture:** Pure layout functions partition and reassemble ordered entries. A low-level v2 store validates canonical files, while a locked repository owns reads, updates, conditional initialization, directory promotion, and crash recovery. Verbs retain the aggregate `{ env, scan_roots, last_scanned_at, objects }` contract so consumers never choose shard files.

**Tech Stack:** Node.js 22+ ESM, native `node:fs/promises`, `node:crypto`, Vitest 3, Bash/Bats, committed JSON.

## Global Constraints

- Follow red-green-refactor for every behavior.
- Keep transformations immutable, modules below 200 lines, and functions below 50 lines.
- Add no dependencies; use native Node APIs.
- Active layout is exactly `metadata.json`, `report.json`, `dashboard.json`, `document.json`, `user.json`, and `others.json` under `environments/<env-id>/inventory/`.
- Preserve exact aggregate order through `{ position, object }` entries.
- Route `report`, `dashboard`, `document`, and `user` to dedicated files; route every other or missing type to `others.json`.
- Lock every production read/write; keep browser capture outside the lock.
- Never fall back to v1 after cutover.
- Preserve the v1 bytes with SHA-256 `670419e449770125a645f5ecb7e777144b31492b175848f03384d170efde9020`.
- Leave `docs/superpowers/plans/2026-07-20-high-priority-issue-374-fixes.md` untouched.

## File Structure

| File | Responsibility |
|---|---|
| `skills/strategy-object-inventory/scripts/lib/inventoryErrors.mjs` | Stable error type and codes. |
| `skills/strategy-object-inventory/scripts/lib/inventoryLayout.mjs` | Pure category routing, partitioning, assembly, and ordering checks. |
| `skills/strategy-object-inventory/scripts/lib/inventoryValidation.mjs` | Exact metadata, filename, envelope, digest, and count validation. |
| `skills/strategy-object-inventory/scripts/lib/inventoryStoreV2.mjs` | Tier-1 canonical v2 I/O; renamed to `inventoryStore.mjs` at cutover. |
| `skills/strategy-object-inventory/scripts/lib/inventoryRecovery.mjs` | Recovery state selection, quarantine, restore, and staging cleanup. |
| `skills/strategy-object-inventory/scripts/lib/inventoryRepository.mjs` | Locked read, update, initialize, promotion, and recovery API. |
| `skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs` | Deterministic one-purpose migrator. |
| `environments/tec-l-1183620/inventory/` | Active metadata and five shards. |
| `environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json` | Immutable v1 archive. |

---

### Task 1: Pure shard layout and stable errors

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryErrors.mjs`
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryLayout.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/inventoryLayout.test.mjs`

**Interfaces:**
- Produces: `InventoryStoreError`, `INVENTORY_CATEGORIES`, `SHARD_FILES`, `categoryForObjectType`, `partitionObjects`, `assembleObjects`, `validateShardMap`.
- Consumes: Plain inventory objects; no I/O.

- [ ] **Step 1: Write the failing tests**

```javascript
import { describe, it, expect } from 'vitest'
import { INVENTORY_CATEGORIES, SHARD_FILES, categoryForObjectType, partitionObjects, assembleObjects } from '../lib/inventoryLayout.mjs'

const object = (name, object_type) => ({ name, object_type, folder_path: 'Shared Reports' })

describe('inventoryLayout', () => {
  it('defines the exact categories and filenames', () => {
    expect(INVENTORY_CATEGORIES).toEqual(['report', 'dashboard', 'document', 'user', 'others'])
    expect(SHARD_FILES).toEqual({ report: 'report.json', dashboard: 'dashboard.json', document: 'document.json', user: 'user.json', others: 'others.json' })
  })

  it.each([
    ['report', 'report'], ['dashboard', 'dashboard'], ['document', 'document'], ['user', 'user'],
    ['prompt', 'others'], ['filter', 'others'], ['theme', 'others'], ['future', 'others'], ['', 'others'], [undefined, 'others'],
  ])('routes %s to %s', (type, category) => expect(categoryForObjectType(type)).toBe(category))

  it('partitions immutably and restores global order', () => {
    const objects = [object('D1', 'dashboard'), object('R1', 'report'), object('P1', 'prompt')]
    const snapshot = structuredClone(objects)
    const shards = partitionObjects(objects)
    expect(shards.dashboard).toEqual([{ position: 0, object: objects[0] }])
    expect(shards.report).toEqual([{ position: 1, object: objects[1] }])
    expect(shards.others).toEqual([{ position: 2, object: objects[2] }])
    expect(shards.user).toEqual([])
    expect(assembleObjects(shards)).toEqual(objects)
    expect(objects).toEqual(snapshot)
  })

  it('rejects duplicate, gapped, negative, non-integer, and wrong-category entries', () => {
    const empty = () => Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, []]))
    const duplicate = empty()
    duplicate.report = [{ position: 0, object: object('R', 'report') }]
    duplicate.dashboard = [{ position: 0, object: object('D', 'dashboard') }]
    expect(() => assembleObjects(duplicate)).toThrow(/INVENTORY_LAYOUT_INVALID/)
    for (const position of [1, -1, 0.5]) {
      const shards = empty()
      shards.report = [{ position, object: object('R', 'report') }]
      expect(() => assembleObjects(shards)).toThrow(/INVENTORY_LAYOUT_INVALID/)
    }
    const wrong = empty()
    wrong.report = [{ position: 0, object: object('D', 'dashboard') }]
    expect(() => assembleObjects(wrong)).toThrow(/wrong category/i)
  })
})
```

- [ ] **Step 2: Verify red**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryLayout.test.mjs`

Expected: FAIL because `inventoryLayout.mjs` does not exist.

- [ ] **Step 3: Implement the pure API**

```javascript
// inventoryErrors.mjs
export class InventoryStoreError extends Error {
  constructor(code, message, context = {}, options = {}) {
    super(`${code}: ${message}`, options)
    this.name = 'InventoryStoreError'
    this.code = code
    Object.assign(this, context)
  }
}
export const inventoryError = (code, message, context = {}, options = {}) => new InventoryStoreError(code, message, context, options)
```

```javascript
// inventoryLayout.mjs
import { inventoryError } from './inventoryErrors.mjs'

export const INVENTORY_CATEGORIES = Object.freeze(['report', 'dashboard', 'document', 'user', 'others'])
export const SHARD_FILES = Object.freeze({ report: 'report.json', dashboard: 'dashboard.json', document: 'document.json', user: 'user.json', others: 'others.json' })

export function categoryForObjectType(type) {
  return ['report', 'dashboard', 'document', 'user'].includes(type) ? type : 'others'
}

export function partitionObjects(objects = []) {
  const initial = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, []]))
  return objects.reduce((result, object, position) => {
    const category = categoryForObjectType(object?.object_type)
    return { ...result, [category]: [...result[category], { position, object }] }
  }, initial)
}

function validateEntry(entry, category) {
  if (Object.keys(entry ?? {}).sort().join(',') !== 'object,position') throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid entry in ${category}`)
  if (!Number.isInteger(entry.position) || entry.position < 0) throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid position in ${category}`)
  if (categoryForObjectType(entry.object?.object_type) !== category) throw inventoryError('INVENTORY_LAYOUT_INVALID', `object stored in wrong category ${category}`)
}

export function validateShardMap(shards) {
  if (Object.keys(shards ?? {}).sort().join(',') !== [...INVENTORY_CATEGORIES].sort().join(',')) throw inventoryError('INVENTORY_LAYOUT_INVALID', 'expected exactly five categories')
  for (const category of INVENTORY_CATEGORIES) {
    if (!Array.isArray(shards[category])) throw inventoryError('INVENTORY_LAYOUT_INVALID', `${category} must be an array`)
    shards[category].forEach((entry) => validateEntry(entry, category))
  }
  return shards
}

export function assembleObjects(shards) {
  validateShardMap(shards)
  const entries = INVENTORY_CATEGORIES.flatMap((category) => shards[category]).sort((a, b) => a.position - b.position)
  entries.forEach((entry, expected) => {
    if (entry.position !== expected) throw inventoryError('INVENTORY_LAYOUT_INVALID', 'positions must be contiguous and unique')
  })
  return entries.map(({ object }) => object)
}
```

- [ ] **Step 4: Verify green**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryLayout.test.mjs skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs skills/strategy-object-inventory/scripts/test/queryCore.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryErrors.mjs skills/strategy-object-inventory/scripts/lib/inventoryLayout.mjs skills/strategy-object-inventory/scripts/test/inventoryLayout.test.mjs
git commit -m "feat(inventory): add pure v2 shard layout"
```

---

### Task 2: Canonical low-level v2 store

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryStoreV2.mjs`
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryValidation.mjs`
- Rewrite test: `skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`
- Create test: `skills/strategy-object-inventory/scripts/test/inventoryValidation.test.mjs`

**Interfaces:**
- Produces: `environmentDirectory`, `inventoryDirectory`, `inventoryPaths`, `emptyInventory`, `buildSnapshot`, `writeStagingSnapshot`, `readInventoryDirectory`.
- `inventoryValidation.mjs` produces `validateMetadata(metadata, directory)`, `validateShardDocument(document, category, metadataEntry, rawBytes)`, and `validateDirectoryEntries(names)`.
- Does not lock or choose recovery actions.

- [ ] **Step 1: Write failing real-filesystem tests**

Use temp directories to assert exact paths, canonical trailing newlines, SHA-256 metadata, all-category round trips, preserved order, dotfile tolerance, unexpected-file rejection, and stable error codes for missing metadata, wrong category, count mismatch, digest mismatch, unsafe filename, and unsupported schema.

Core assertions:

```javascript
const inventory = {
  env: { id: 'e1', project: 'P' }, scan_roots: [], last_scanned_at: '2026-07-20T00:00:00Z',
  objects: [
    { name: 'D1', object_type: 'dashboard', folder_path: 'f' },
    { name: 'R1', object_type: 'report', folder_path: 'f' },
    { name: 'P1', object_type: 'prompt', folder_path: 'f' },
  ],
}
const staged = await writeStagingSnapshot(repoRoot, 'e1', inventory)
expect(await readInventoryDirectory(staged)).toEqual(inventory)
expect(readFileSync(join(staged, 'report.json'), 'utf8').endsWith('\n')).toBe(true)
writeFileSync(join(staged, 'extra.txt'), 'x')
await expect(readInventoryDirectory(staged)).rejects.toMatchObject({ code: 'INVENTORY_LAYOUT_INVALID' })
```

- [ ] **Step 2: Verify red**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`

Expected: FAIL because `inventoryStoreV2.mjs` does not exist.

- [ ] **Step 3: Implement canonical snapshot construction**

```javascript
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES, assembleObjects, partitionObjects } from './inventoryLayout.mjs'
import { inventoryError } from './inventoryErrors.mjs'

export const SCHEMA_VERSION = 2
export const canonicalJson = (value) => `${JSON.stringify(value, null, 2)}\n`
export const sha256 = (text) => createHash('sha256').update(text).digest('hex')
export const environmentDirectory = (repoRoot, envId) => join(repoRoot, 'environments', envId)
export const inventoryDirectory = (repoRoot, envId) => join(environmentDirectory(repoRoot, envId), 'inventory')
export const emptyInventory = (env) => ({ env, scan_roots: [], last_scanned_at: null, objects: [] })

export function inventoryPaths(repoRoot, envId) {
  const directory = inventoryDirectory(repoRoot, envId)
  return { directory, metadata: join(directory, 'metadata.json'), ...Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, join(directory, SHARD_FILES[category])])) }
}

export function buildSnapshot(inventory) {
  const shards = partitionObjects(inventory.objects ?? [])
  const documents = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, { schema_version: 2, category, entries: shards[category] }]))
  const bytes = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, canonicalJson(documents[category])]))
  const metadata = {
    schema_version: 2, env: inventory.env, scan_roots: inventory.scan_roots ?? [],
    last_scanned_at: inventory.last_scanned_at ?? null,
    shards: Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, { file: SHARD_FILES[category], count: shards[category].length, sha256: sha256(bytes[category]) }])),
    total_objects: inventory.objects?.length ?? 0,
  }
  return { metadata, documents, bytes: { ...bytes, metadata: canonicalJson(metadata) } }
}

export async function writeStagingSnapshot(repoRoot, envId, inventory) {
  const directory = join(environmentDirectory(repoRoot, envId), `.inventory-staging-${process.pid}-${randomUUID()}`)
  await mkdir(directory, { recursive: true })
  const snapshot = buildSnapshot(inventory)
  await Promise.all(INVENTORY_CATEGORIES.map((category) => writeFile(join(directory, SHARD_FILES[category]), snapshot.bytes[category], 'utf8')))
  await writeFile(join(directory, 'metadata.json'), snapshot.bytes.metadata, 'utf8')
  await readInventoryDirectory(directory)
  return directory
}
```

Implement the validation helpers in `inventoryValidation.mjs` so `readInventoryDirectory` accepts exactly six non-dot files, requires the five fixed metadata keys and filenames, checks raw-byte digests/counts/envelopes, calls `assembleObjects`, and returns only the aggregate contract. Throw the spec's exact error codes with `path` and `category` context.

- [ ] **Step 4: Verify green and size gates**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryLayout.test.mjs skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`

Expected: PASS. Both production modules remain below 200 lines.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryStoreV2.mjs skills/strategy-object-inventory/scripts/lib/inventoryValidation.mjs skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs skills/strategy-object-inventory/scripts/test/inventoryValidation.test.mjs
git commit -m "feat(inventory): add canonical v2 store"
```

---

### Task 3: Locked repository and complete crash recovery

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryRecovery.mjs`
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryRepository.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs`
- Modify: `skills/strategy-object-inventory/scripts/lib/inventoryLock.mjs`

**Interfaces:**
- Produces: `readInventory`, `updateInventory`, `initializeInventory`.
- Internal contracts: `recoverInventoryState(repoRoot, envId) -> { status: 'valid'|'missing' }`, `promoteStaging(repoRoot, envId, staging, options) -> void`, and `activeSnapshotEquals(repoRoot, envId, desired) -> boolean` by comparing all six active bytes with `buildSnapshot(desired)`.
- Stable error codes: `INVENTORY_SCHEMA_UNSUPPORTED`, `INVENTORY_LAYOUT_INVALID`, `INVENTORY_SHARD_MISSING`, `INVENTORY_SHARD_INVALID`, `INVENTORY_RECOVERY_FAILED`, and `INVENTORY_ALREADY_EXISTS`; recovery failures retain active error in `cause` and rollback error in `rollbackCause`.
- Uses the environment directory as the single lock key.

- [ ] **Step 1: Write failing recovery tests**

Use real directories for every state:

```javascript
const recoveryCases = [
  ['valid', 'missing', 'active'], ['valid', 'valid', 'active'], ['valid', 'invalid', 'active'],
  ['missing', 'valid', 'rollback'], ['invalid', 'valid', 'rollback'], ['missing', 'missing', 'missing'],
  ['invalid', 'missing', 'specific-error'], ['missing', 'invalid', 'recovery-error'], ['invalid', 'invalid', 'recovery-error'],
]
```

Add tests that concurrent `updateInventory` calls retain both objects; identical initialization leaves all six bytes and mtimes unchanged; different initialization throws `INVENTORY_ALREADY_EXISTS` without writes; and injected failures after each directory rename recover on the next locked access.

- [ ] **Step 2: Verify red**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs`

Expected: FAIL because repository/recovery modules do not exist.

- [ ] **Step 3: Implement recovery selection**

```javascript
export function selectRecoveryAction(activeState, rollbackState) {
  return {
    'valid:missing': 'use-active',
    'valid:valid': 'use-active-remove-rollback',
    'valid:invalid': 'use-active-quarantine-rollback',
    'missing:valid': 'restore-rollback',
    'invalid:valid': 'quarantine-active-restore-rollback',
    'missing:missing': 'missing',
    'invalid:missing': 'throw-active',
    'missing:invalid': 'throw-recovery',
    'invalid:invalid': 'throw-recovery',
  }[`${activeState}:${rollbackState}`]
}
```

Implement effects that quarantine invalid evidence as `.inventory-invalid-<role>-<timestamp>-<pid>/`, restore valid rollback state, preserve `cause`/`rollbackCause`, and remove exact `.inventory-staging-*` siblings only after resolving to valid or missing.

- [ ] **Step 4: Implement the repository**

```javascript
export async function readInventory(repoRoot, envId, seed) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    return state.status === 'missing' ? structuredClone(seed) : readInventoryDirectory(inventoryDirectory(repoRoot, envId))
  })
}

export async function updateInventory(repoRoot, envId, seed, transform) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    const current = state.status === 'missing' ? structuredClone(seed) : await readInventoryDirectory(inventoryDirectory(repoRoot, envId))
    const next = await transform(current)
    const staging = await writeStagingSnapshot(repoRoot, envId, next)
    await promoteStaging(repoRoot, envId, staging)
    return next
  })
}

export async function initializeInventory(repoRoot, envId, desired) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    if (state.status === 'missing') {
      await promoteStaging(repoRoot, envId, await writeStagingSnapshot(repoRoot, envId, desired))
      return { created: true, identical: false }
    }
    if (await activeSnapshotEquals(repoRoot, envId, desired)) return { created: false, identical: true }
    throw inventoryError('INVENTORY_ALREADY_EXISTS', `different v2 inventory exists for ${envId}`, { envId })
  })
}
```

`promoteStaging` renames active to `.inventory-rollback`, staging to active, validates active, then removes rollback. A test-only `onStep(step)` callback enables real-filesystem fault injection without module mocks.

- [ ] **Step 5: Verify green**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs skills/strategy-object-inventory/scripts/test/inventoryLock.test.mjs`

Expected: PASS. Update lock comments from “file” to “snapshot”; retain 30-second max age and 60-second timeout.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryRecovery.mjs skills/strategy-object-inventory/scripts/lib/inventoryRepository.mjs skills/strategy-object-inventory/scripts/lib/inventoryLock.mjs skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs skills/strategy-object-inventory/scripts/test/inventoryLock.test.mjs
git commit -m "feat(inventory): add locked v2 repository recovery"
```

---

### Task 4: Deterministic migrator and real shard generation

**Files:**
- Create: `skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/migrate-v1-to-v2.test.mjs`
- Create: `environments/tec-l-1183620/inventory/metadata.json`
- Create: `environments/tec-l-1183620/inventory/report.json`
- Create: `environments/tec-l-1183620/inventory/dashboard.json`
- Create: `environments/tec-l-1183620/inventory/document.json`
- Create: `environments/tec-l-1183620/inventory/user.json`
- Create: `environments/tec-l-1183620/inventory/others.json`

**Interfaces:**
- CLI: `node migrate-v1-to-v2.mjs --env-id <env-id> [--source <path>]`.
- Uses `initializeInventory`; no force option.

- [ ] **Step 1: Write failing subprocess tests**

Test missing `--env-id` (exit 2), malformed source (exit 1), first creation, identical no-write rerun with unchanged mtimes, different active store rejection/preservation, and explicit archive source without auto-discovery.

- [ ] **Step 2: Verify red**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/migrate-v1-to-v2.test.mjs`

Expected: FAIL because the CLI does not exist.

- [ ] **Step 3: Implement the narrow CLI**

```javascript
export function parseMigrationArgs(argv) {
  const flags = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--env-id' || arg === '--source') flags[arg.slice(2)] = argv[index += 1]
    else throw new Error(`unknown argument: ${arg}`)
  }
  return flags
}

export async function migrateMain(argv, env = process.env) {
  const flags = parseMigrationArgs(argv)
  if (!flags['env-id']) return { code: 2, message: 'Usage: migrate-v1-to-v2.mjs --env-id <env-id> [--source <path>]' }
  const repoRoot = env.QA_SKILLS_REPO_ROOT ?? execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
  const source = resolve(repoRoot, flags.source ?? `environments/${flags['env-id']}/inventory.json`)
  const desired = JSON.parse(await readFile(source, 'utf8'))
  const result = await initializeInventory(repoRoot, flags['env-id'], desired)
  return { code: 0, message: result.created ? 'created v2 inventory' : 'v2 inventory already identical' }
}
```

The main guard maps usage to 2, thrown errors to 1, success to 0, and never accepts `--force`.

- [ ] **Step 4: Verify green and generate real files**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/migrate-v1-to-v2.test.mjs`

Then run: `node skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs --env-id tec-l-1183620`

Expected: `created v2 inventory`.

Validate aggregate deep equality with v1, counts `126/84/10/0/33`, `others` subtype counts `27/3/3`, and approved digests:

```text
report    2606f090e6bdad2dbde34c0e90bcd2af0a8a29f36663e00f3a28b31dd2b7b3c7
dashboard 2316b2b67f6ab7ce6d83c5f4786dcab6661138d68f5fa1986fddc122089aa563
document  e2854dc88fde570256501f8082a5df499caec6c7656222c43dbe0dfa6126f8d7
user      a08818b7adcee7de2626b8212c9a40c0bbe3ad85d7dded44a88a8825492d5d5b
others    cf0393d43aa201bc4e13af2428882719c9f55347a4a12063c92c94117bad8dad
```

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs skills/strategy-object-inventory/scripts/test/migrate-v1-to-v2.test.mjs environments/tec-l-1183620/inventory
git commit -m "feat(inventory): migrate tec-l-1183620 to v2 shards"
```

---

### Task 5: Cut callees over to the v2 repository

**Files:**
- Replace: `skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs` with renamed `inventoryStoreV2.mjs`
- Modify: `skills/strategy-object-inventory/scripts/lib/inventoryRepository.mjs`
- Modify: `skills/strategy-object-inventory/scripts/lib/verbs.mjs`
- Modify: `skills/strategy-object-inventory/scripts/cli.mjs`
- Modify: `skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`
- Modify: `skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/verbs.test.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs`

**Interfaces:** Existing verb signatures, CLI flags, output, and aggregate shapes remain unchanged.

- [ ] **Step 1: Add failing tests**

Assert per-type physical routing, type-refresh movement between shards, multi-category sync-run, concurrent-record preservation, and scan behavior where a record written during browser capture survives the final merge.

- [ ] **Step 2: Verify red**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/verbs.test.mjs skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs`

Expected: FAIL because callees still use v1.

- [ ] **Step 3: Promote final store name and refactor verbs**

Rename `inventoryStoreV2.mjs` to `inventoryStore.mjs`; update repository and test imports. Remove direct store/lock imports from verbs.

```javascript
export async function recordVerb({ repoRoot, envId, object, scannedAt }) {
  const normalized = withDerivedFeatureTags(object)
  await updateInventory(repoRoot, envId, emptyInventory({ id: envId }), (inventory) => mergeObjects(inventory, [normalized], { scannedAt }))
  return { written: true }
}

export async function queryVerb({ repoRoot, envId, filter }) {
  return queryCore(await readInventory(repoRoot, envId, emptyInventory({ id: envId })), filter)
}
```

Build sync-run objects before `updateInventory`, then merge once inside its transform.

- [ ] **Step 4: Fix scan lock scope**

Read current scan roots through `readInventory`, release the lock, capture/parse browser rows, then call `updateInventory` and merge into the freshly reloaded aggregate. Never save the pre-scan snapshot.

- [ ] **Step 5: Verify green**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs skills/strategy-object-inventory/scripts/lib/inventoryRepository.mjs skills/strategy-object-inventory/scripts/lib/verbs.mjs skills/strategy-object-inventory/scripts/cli.mjs skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs skills/strategy-object-inventory/scripts/test/inventoryRepository.test.mjs skills/strategy-object-inventory/scripts/test/verbs.test.mjs skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs
git add -u skills/strategy-object-inventory/scripts/lib/inventoryStoreV2.mjs
git commit -m "refactor(inventory): cut callers over to v2 repository"
```

---

### Task 6: Migrate consumer integration coverage

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.envSearch.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/inventoryQuery.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/stage2SeedBranch.test.mjs`
- Create: `skills/strategy-object-inventory/scripts/test/realInventoryRegression.test.mjs`

**Interfaces:** Production consumers remain shard-agnostic and continue using verbs.

- [ ] **Step 1: Replace direct v1 fixtures**

```javascript
async function makeRepoWithInventory(envId, objects) {
  const root = mkdtempSync(join(tmpdir(), 'objmanifest-env-'))
  await initializeInventory(root, envId, { env: { id: envId }, scan_roots: [], last_scanned_at: null, objects })
  return root
}
```

Update callers to await this helper. In Stage-5 tests, use `readInventory` for logical assertions and inspect `dashboard.json` only in the routing-specific assertion. Confirm no root `inventory.json` is written.

- [ ] **Step 2: Add exact real-data regression**

```javascript
it('preserves aggregate and limited queries exactly', async () => {
  const v1 = JSON.parse(readFileSync(join(REPO_ROOT, 'environments', ENV_ID, 'inventory.json'), 'utf8'))
  const v2 = await readInventory(REPO_ROOT, ENV_ID, emptyInventory({ id: ENV_ID }))
  expect(v2).toEqual(v1)
  for (const feature of ['BCIN-8324', 'BCIN-8337', 'BCED-4945']) {
    expect(queryCore(v2, { feature, limit: 30 })).toEqual(queryCore(v1, { feature, limit: 30 }))
  }
})
```

- [ ] **Step 3: Run targeted consumer suites**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.envSearch.test.mjs skills/qa-browser-test/scripts/test/inventoryQuery.test.mjs skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs skills/qa-browser-test/scripts/test/stage2SeedBranch.test.mjs skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.envSearch.test.mjs skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs skills/qa-browser-test/scripts/test/inventoryQuery.test.mjs skills/qa-browser-test/scripts/test/stage2SeedBranch.test.mjs skills/strategy-object-inventory/scripts/test/realInventoryRegression.test.mjs
git commit -m "test(inventory): migrate consumer coverage to v2"
```

---

### Task 7: Archive v1, update contracts, and pass final gates

**Files:**
- Move: `environments/tec-l-1183620/inventory.json` to `environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`
- Modify: `skills/strategy-object-inventory/scripts/test/realInventoryRegression.test.mjs`
- Modify: `skills/strategy-object-inventory/SKILL.md`
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Modify: `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`
- Modify: `skills/qa-browser-test/SKILL.md`
- Modify: `skills/qa-browser-test/docs/workflow-diagram.html`
- Modify: `skills/strategy-test/SKILL.md`
- Modify: `lib/inventoryMatchPlan.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`
- Modify: `CONTEXT.md`
- Modify: `docs/adr/0009-committed-env-keyed-object-inventory-populated-by-browser-scan.md`
- Modify: `CHANGELOG.md`

**Interfaces:** Final runtime has v2 only; archive access is always explicit.

- [ ] **Step 1: Add archive-isolation tests**

Assert an archive-only temp repo and a root-v1-only temp repo both return the seed. Change the real regression source to the explicit archive path; observe failure before the move.

- [ ] **Step 2: Archive and verify v1**

Run: `mkdir -p environments/tec-l-1183620/archive`

Run: `git mv environments/tec-l-1183620/inventory.json environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`

Run: `shasum -a 256 environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`

Expected: `670419e449770125a645f5ecb7e777144b31492b175848f03384d170efde9020`.

- [ ] **Step 3: Update active documentation**

Replace current-contract paths with `environments/<env-id>/inventory/`. Add a dated v2 amendment to ADR 0009 covering five categories, metadata, ordered envelopes, the repository boundary, locked swap recovery, and audit-only archive. Preserve historical v1 text. Record the migration in `CHANGELOG.md`.

- [ ] **Step 4: Prove no active v1 dependency remains**

Run: `rg -n --glob '!docs/superpowers/**' --glob '!docs/2026-*/**' 'inventoryPath\(|join\([^\n]*inventory\.json|environments/<env-id>/inventory\.json' skills lib tests CONTEXT.md docs/adr`

Expected: no active source/test dependency; labeled ADR history may remain.

- [ ] **Step 5: Run targeted gates**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.envSearch.test.mjs skills/qa-browser-test/scripts/test/inventoryQuery.test.mjs skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs skills/qa-browser-test/scripts/test/stage2SeedBranch.test.mjs skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs`

Run: `npx bats tests/bash/strategy-test-topic-map-inventory.bats`

Run: `npx bats tests/bash/qa-dep-classifier-inventory-rule.bats`

Expected: PASS.

- [ ] **Step 6: Run repository-wide verification**

Run: `npm test`

Expected: PASS. Run `git diff --check`; verify all changed modules/functions remain inside size gates and extract helpers if needed.

- [ ] **Step 7: Commit**

```bash
git add environments/tec-l-1183620 skills/strategy-object-inventory/SKILL.md skills/strategy-object-inventory/scripts/test/realInventoryRegression.test.mjs skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs skills/qa-browser-test/SKILL.md skills/qa-browser-test/docs/workflow-diagram.html skills/strategy-test/SKILL.md lib/inventoryMatchPlan.mjs CONTEXT.md docs/adr/0009-committed-env-keyed-object-inventory-populated-by-browser-scan.md CHANGELOG.md
git commit -m "docs(inventory): archive v1 and document shard store"
```

Confirm the unrelated untracked plan is absent from the staged diff.

## Final Verification Checklist

- [ ] Active v2 has six exact files and 253 ordered objects.
- [ ] Counts are report 126, dashboard 84, document 10, user 0, others 33.
- [ ] Archive hash is exact and runtime ignores archive/root v1.
- [ ] Limited results match v1 for `BCIN-8324`, `BCIN-8337`, and `BCED-4945`.
- [ ] Every production access uses the locked repository.
- [ ] Browser capture is unlocked; final scan merge reloads current state.
- [ ] All nine recovery states and promotion interruption points pass.
- [ ] Identical migration is a no-write no-op; different v2 remains untouched.
- [ ] Targeted Vitest/Bash suites and `npm test` pass.
