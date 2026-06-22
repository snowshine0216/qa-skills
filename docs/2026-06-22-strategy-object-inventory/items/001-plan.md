# strategy-object-inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new `strategy-object-inventory` skill that owns a committed, env-keyed inventory of reusable test objects, plus a shared `lib/env-id.mjs` helper and additive consumer integrations (qa-plan-orchestrator Phase 7, qa-browser-test Stage 2/3/5, strategy-test Topic Map) so browser QA reuses existing objects instead of re-creating them.

**Architecture:** A pure functional core (`envIdFromUrl`, `scanParser`, `inventoryMerge`, `queryCore`, `resultToInventory`) does all computation; thin I/O wrappers (file read/write, a browser scan adapter) sit at the edges. The new skill is the **only writer/owner** of `environments/<env-id>/inventory.json`. Consumers only **query** it (read-only, pure core) and Stage 5 calls one best-effort **record** verb. Browser fragility is contained to one adapter behind a `BROWSER_CAPTURE_UNAVAILABLE` guard.

**Tech Stack:** Node 22+ ESM (`.mjs`), vitest, bash entry script sourcing nvm, playwright-cli via the `strategy-test` knowledge skill (login as `mstr1`, BI Web `mstrWeb` surface).

## Global Constraints

- **Node:** 22+ (`.nvmrc` = `22`), ESM only (`"type": "module"`), native `fetch`, `const` by default.
- **Test runner:** vitest. Import `{ describe, it, expect }` from `'vitest'`. NOT `node:test`.
- **Test layout:** skill tests in `skills/strategy-object-inventory/scripts/test/*.test.mjs`; lib tests in `lib/tests/*.test.mjs`. Tests mirror source filenames.
- **Purity:** pure modules in `scripts/lib/` and `lib/` — no I/O, no logging, no mutation of arguments. Return new objects via spread. I/O only at CLI-entry / adapter edges.
- **Store path (LOCKED):** repo-root `environments/<env-id>/inventory.json`. `env-id` = first host label of the env URL (e.g. `tec-l-1183620`), overridable with `--env-id`.
- **Scan surface (LOCKED):** BI Web `mstrWeb`, login as `mstr1` via `strategy-test`. Browser adapter stays surface-agnostic (switchable to Library).
- **Merge key:** `(folder_path, name)` case-insensitive. Re-scans add/update only — never auto-delete. `source: "created"` rows are NEVER clobbered by a scan.
- **Consumer hooks are non-fatal:** a missing/disabled inventory never blocks a run. Stage 5 record opt-out via `QA_OBJECT_INVENTORY_SYNC=0`.
- **Telemetry epilogue** runs after the skill workflow (documented in SKILL.md, invoked by the caller — NOT inside skill code):
  ```bash
  "${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "strategy-object-inventory" "success" 2>/dev/null || true
  ```
- **v1 Non-goals (YAGNI):** no multi-env federation, no auto-prune (record `last_seen_at` only), no rich capability extraction, no new credential storage.
- **Commit cadence:** one commit per task. Sub-branch for impl is `claude/strategy-object-inventory-001`; do NOT push (orchestrator handles pushes).

---

## File Structure

**New shared helper**
- `lib/env-id.mjs` — `envIdFromUrl(url)` → first host label. (≥2 skills consume it → belongs in `lib/`.)
- `lib/tests/env-id.test.mjs` — pure tests.

**New skill `skills/strategy-object-inventory/`** (mirrors `skills/qa-plan-gap-miner/` layout)
- `SKILL.md` — frontmatter (`name`/`description`/`version`/`command`), verb docs, telemetry epilogue.
- `scripts/run.sh` — nvm-sourcing bash entry; forwards argv to `cli.mjs`.
- `scripts/cli.mjs` — arg parser + verb dispatch + `main` guard. I/O edge.
- `scripts/lib/inventoryStore.mjs` — I/O: load/save `environments/<env-id>/inventory.json` (read JSON, write atomic). Edge.
- `scripts/lib/inventoryMerge.mjs` — **pure**: fold parsed objects into an inventory (merge key, never-clobber-created, refresh timestamps).
- `scripts/lib/scanParser.mjs` — **pure**: raw browser rows → normalized inventory objects.
- `scripts/lib/queryCore.mjs` — **pure**: load → filter (keywords/type/feature) → deterministic token-overlap rank → limit.
- `scripts/lib/resultToInventory.mjs` — **pure**: a Stage-5 `result.json` + context → a `source:"created"` inventory object.
- `scripts/lib/scanAdapter.mjs` — I/O: browser walk via strategy-test; returns raw rows OR throws `BROWSER_CAPTURE_UNAVAILABLE`. Edge (interface-level sketch).
- `scripts/lib/verbs.mjs` — I/O orchestration: wires store + pure cores for `scan`/`query`/`record`/`sync-run`. Edge.
- `scripts/test/*.test.mjs` — vitest tests mirroring each lib module + a subprocess smoke test of `cli.mjs scan`.

**Consumer edits (additive)**
- `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs` — append inventory seed block in `buildDepClassifierPrompt`.
- `skills/qa-plan-orchestrator/scripts/lib/inventorySeedBlock.mjs` (NEW, pure) — build the `## Existing Objects (inventory)` seed-block text.
- `.claude/agents/qa-dep-classifier.agent.md` + `.github/agents/qa-dep-classifier.agent.md` — one additive `source:"inventory"` rule.
- `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` — best-effort `record` hook after a successful created object.
- `skills/strategy-test/SKILL.md` — one Topic-Map line.

---

## Task 1: Shared env-id helper (`lib/env-id.mjs`)

**Files:**
- Create: `lib/env-id.mjs`
- Test: `lib/tests/env-id.test.mjs`

**Interfaces:**
- Produces: `envIdFromUrl(url: string) → string` — the first DNS host label. `envIdFromUrl('https://tec-l-1183620.labs.microstrategy.com/MicroStrategy') → 'tec-l-1183620'`. Throws on non-string/empty/unparseable input.

- [ ] **Step 1: Write the failing test**

Create `lib/tests/env-id.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { envIdFromUrl } from '../env-id.mjs'

describe('envIdFromUrl', () => {
  it('returns the first host label of a full URL', () => {
    expect(envIdFromUrl('https://tec-l-1183620.labs.microstrategy.com/MicroStrategy'))
      .toBe('tec-l-1183620')
  })

  it('handles a bare host without scheme', () => {
    expect(envIdFromUrl('tec-l-1183620.labs.microstrategy.com')).toBe('tec-l-1183620')
  })

  it('returns the whole host when there is a single label', () => {
    expect(envIdFromUrl('http://localhost:8080/app')).toBe('localhost')
  })

  it('lowercases the label', () => {
    expect(envIdFromUrl('https://TEC-L-9.example.com')).toBe('tec-l-9')
  })

  it('throws on empty or non-string input', () => {
    expect(() => envIdFromUrl('')).toThrow(/url/)
    expect(() => envIdFromUrl(null)).toThrow(/url/)
    expect(() => envIdFromUrl(42)).toThrow(/url/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/tests/env-id.test.mjs`
Expected: FAIL — `Failed to resolve import "../env-id.mjs"` / module not found.

- [ ] **Step 3: Write minimal implementation**

Create `lib/env-id.mjs`:

```javascript
// Pure: derive a stable env id (first host label) from an environment URL.
// Used by ≥2 skills (strategy-object-inventory + consumers) so it lives in lib/.

export function envIdFromUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    throw new Error('envIdFromUrl: url must be a non-empty string')
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`
  let host
  try {
    host = new URL(withScheme).hostname
  } catch {
    throw new Error(`envIdFromUrl: could not parse url '${url}'`)
  }
  if (!host) throw new Error(`envIdFromUrl: no host in url '${url}'`)
  return host.split('.')[0].toLowerCase()
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/tests/env-id.test.mjs`
Expected: PASS — 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/env-id.mjs lib/tests/env-id.test.mjs
git commit -m "feat(env-id): add shared envIdFromUrl helper"
```

---

## Task 2: Pure scan parser (`scanParser.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/scanParser.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/scanParser.test.mjs`

**Interfaces:**
- Consumes: raw rows from the scan adapter — `{ name, type, owner, folder_path, recursiveContext? }`.
- Produces: `parseScanRows(rawRows: Row[], context: { project, scannedAt }) → InventoryObject[]`. Each `InventoryObject` matches the design schema: `{ name, object_type, object_id, folder_path, owner, project, capabilities, open_url, source, created_by_run, feature_tags, captured_at, last_seen_at, deep }`.
- Helper produced (exported for reuse + test): `normalizeObjectType(rawType: string) → string` mapping vendor labels to the enum `report|dashboard|document|dossier|cube|dataset|prompt|personal_view|filter|metric|attribute|user|folder|other`.
- Helper produced: `featureTagsFromFolder(folderPath: string) → string[]` — extracts a Jira-key-shaped leaf (e.g. `BCED-4819`).

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/scanParser.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { parseScanRows, normalizeObjectType, featureTagsFromFolder } from '../lib/scanParser.mjs'

const CTX = { project: 'MicroStrategy Tutorial', scannedAt: '2026-06-22T00:00:00Z' }

describe('normalizeObjectType', () => {
  it('maps common vendor labels to the enum', () => {
    expect(normalizeObjectType('Report')).toBe('report')
    expect(normalizeObjectType('Dossier')).toBe('dossier')
    expect(normalizeObjectType('Intelligent Cube')).toBe('cube')
    expect(normalizeObjectType('Document')).toBe('document')
    expect(normalizeObjectType('Folder')).toBe('folder')
  })
  it('falls back to "other" for unknown labels', () => {
    expect(normalizeObjectType('Whatzit')).toBe('other')
  })
})

describe('featureTagsFromFolder', () => {
  it('extracts a Jira-key leaf', () => {
    expect(featureTagsFromFolder('Shared Reports/BCED-4819')).toEqual(['BCED-4819'])
  })
  it('returns [] when no key-shaped leaf', () => {
    expect(featureTagsFromFolder('Shared Reports')).toEqual([])
  })
})

describe('parseScanRows', () => {
  it('normalizes a shallow row into a full inventory object', () => {
    const rows = [{ name: 'Normal report - bxu', type: 'Report', owner: 'bxu', folder_path: 'Shared Reports/BCED-4819' }]
    const [obj] = parseScanRows(rows, CTX)
    expect(obj).toEqual({
      name: 'Normal report - bxu',
      object_type: 'report',
      object_id: null,
      folder_path: 'Shared Reports/BCED-4819',
      owner: 'bxu',
      project: 'MicroStrategy Tutorial',
      capabilities: [],
      open_url: null,
      source: 'scanned',
      created_by_run: null,
      feature_tags: ['BCED-4819'],
      captured_at: '2026-06-22T00:00:00Z',
      last_seen_at: '2026-06-22T00:00:00Z',
      deep: false,
    })
  })

  it('carries object_id/open_url/capabilities from a deep row and sets deep:true', () => {
    const rows = [{ name: 'D1', type: 'Dossier', owner: 'xuyin', folder_path: 'Shared Reports',
      object_id: 'ABC123', open_url: 'https://h/app/x', capabilities: ['prompted'] }]
    const [obj] = parseScanRows(rows, CTX)
    expect(obj.object_id).toBe('ABC123')
    expect(obj.open_url).toBe('https://h/app/x')
    expect(obj.capabilities).toEqual(['prompted'])
    expect(obj.deep).toBe(true)
  })

  it('does not mutate input rows', () => {
    const rows = [{ name: 'X', type: 'Report', owner: 'o', folder_path: 'Shared Reports' }]
    const snapshot = JSON.stringify(rows)
    parseScanRows(rows, CTX)
    expect(JSON.stringify(rows)).toBe(snapshot)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/scanParser.test.mjs`
Expected: FAIL — module `../lib/scanParser.mjs` not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/scanParser.mjs`:

```javascript
// Pure: raw browser scan rows -> normalized inventory objects. No I/O.

const TYPE_MAP = {
  report: 'report', dashboard: 'dashboard', dossier: 'dossier', document: 'document',
  cube: 'cube', 'intelligent cube': 'cube', dataset: 'dataset', prompt: 'prompt',
  'personal view': 'personal_view', personal_view: 'personal_view', filter: 'filter',
  metric: 'metric', attribute: 'attribute', user: 'user', folder: 'folder',
}

const JIRA_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

export function normalizeObjectType(rawType) {
  const key = String(rawType ?? '').trim().toLowerCase()
  return TYPE_MAP[key] ?? 'other'
}

export function featureTagsFromFolder(folderPath) {
  const leaf = String(folderPath ?? '').split('/').pop() ?? ''
  return JIRA_KEY_RE.test(leaf) ? [leaf] : []
}

export function parseScanRows(rawRows, context) {
  const { project, scannedAt } = context
  return (rawRows ?? []).map((row) => {
    const deep = Boolean(row.object_id || row.open_url || (row.capabilities && row.capabilities.length))
    return {
      name: row.name,
      object_type: normalizeObjectType(row.type),
      object_id: row.object_id ?? null,
      folder_path: row.folder_path,
      owner: row.owner ?? null,
      project,
      capabilities: row.capabilities ?? [],
      open_url: row.open_url ?? null,
      source: 'scanned',
      created_by_run: null,
      feature_tags: featureTagsFromFolder(row.folder_path),
      captured_at: scannedAt,
      last_seen_at: scannedAt,
      deep,
    }
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/scanParser.test.mjs`
Expected: PASS — all scanParser tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/scanParser.mjs skills/strategy-object-inventory/scripts/test/scanParser.test.mjs
git commit -m "feat(inventory): pure scanParser (rows -> inventory objects)"
```

---

## Task 3: Pure inventory merge (`inventoryMerge.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryMerge.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs`

**Interfaces:**
- Produces: `mergeObjects(inventory: Inventory, incoming: InventoryObject[], opts: { scannedAt: string }) → Inventory`.
  - Merge key `(folder_path, name)` lower-cased.
  - Update-in-place refreshes `last_seen_at` (and deep fields if the incoming row is deeper); keeps existing `captured_at`.
  - A `source:"created"` existing row is NEVER overwritten by a `source:"scanned"` incoming row (timestamps may still refresh).
  - Adds new rows that have no match.
  - Sets `inventory.last_scanned_at = opts.scannedAt` (only when called by scan; `record`/`sync-run` pass their own merge — see Task 7).
  - Never mutates `inventory` or `incoming`.
- Produces: `mergeKey(obj) → string` (exported for query/record reuse).

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mergeObjects, mergeKey } from '../lib/inventoryMerge.mjs'

const base = (objects = []) => ({
  env: { id: 'tec-l-1183620' }, scan_roots: [], last_scanned_at: '2026-01-01T00:00:00Z', objects,
})
const scanned = (over = {}) => ({
  name: 'R1', object_type: 'report', object_id: null, folder_path: 'Shared Reports/BCED-4819',
  owner: 'bxu', project: 'P', capabilities: [], open_url: null, source: 'scanned',
  created_by_run: null, feature_tags: ['BCED-4819'], captured_at: '2026-06-22T00:00:00Z',
  last_seen_at: '2026-06-22T00:00:00Z', deep: false, ...over,
})

describe('mergeKey', () => {
  it('is case-insensitive on (folder_path, name)', () => {
    expect(mergeKey({ folder_path: 'Shared Reports', name: 'R1' }))
      .toBe(mergeKey({ folder_path: 'shared reports', name: 'r1' }))
  })
})

describe('mergeObjects', () => {
  const opts = { scannedAt: '2026-06-22T00:00:00Z' }

  it('adds a brand-new object', () => {
    const out = mergeObjects(base(), [scanned()], opts)
    expect(out.objects).toHaveLength(1)
    expect(out.objects[0].name).toBe('R1')
    expect(out.last_scanned_at).toBe('2026-06-22T00:00:00Z')
  })

  it('updates an existing scanned row in place and refreshes last_seen_at', () => {
    const existing = scanned({ last_seen_at: '2026-05-01T00:00:00Z', captured_at: '2026-05-01T00:00:00Z' })
    const out = mergeObjects(base([existing]), [scanned()], opts)
    expect(out.objects).toHaveLength(1)
    expect(out.objects[0].last_seen_at).toBe('2026-06-22T00:00:00Z')
    expect(out.objects[0].captured_at).toBe('2026-05-01T00:00:00Z')
  })

  it('promotes a shallow row to deep fields when the incoming row is deeper', () => {
    const existing = scanned()
    const deeper = scanned({ object_id: 'GUID9', open_url: 'https://h/x', capabilities: ['prompted'], deep: true })
    const out = mergeObjects(base([existing]), [deeper], opts)
    expect(out.objects[0].object_id).toBe('GUID9')
    expect(out.objects[0].deep).toBe(true)
  })

  it('never clobbers a source:"created" row with a scanned row', () => {
    const created = scanned({ source: 'created', created_by_run: 'run-42', object_id: 'CREATED-GUID' })
    const out = mergeObjects(base([created]), [scanned({ object_id: null })], opts)
    expect(out.objects[0].source).toBe('created')
    expect(out.objects[0].created_by_run).toBe('run-42')
    expect(out.objects[0].object_id).toBe('CREATED-GUID')
    expect(out.objects[0].last_seen_at).toBe('2026-06-22T00:00:00Z')
  })

  it('is idempotent — merging the same row twice yields one row', () => {
    const once = mergeObjects(base(), [scanned()], opts)
    const twice = mergeObjects(once, [scanned()], opts)
    expect(twice.objects).toHaveLength(1)
  })

  it('does not mutate the input inventory or incoming array', () => {
    const inv = base([scanned()])
    const snapInv = JSON.stringify(inv)
    const incoming = [scanned({ name: 'R2' })]
    const snapIn = JSON.stringify(incoming)
    mergeObjects(inv, incoming, opts)
    expect(JSON.stringify(inv)).toBe(snapInv)
    expect(JSON.stringify(incoming)).toBe(snapIn)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/inventoryMerge.mjs`:

```javascript
// Pure: fold incoming objects into an inventory. No I/O, no mutation.

export function mergeKey(obj) {
  return `${String(obj.folder_path ?? '').toLowerCase()}\u0000${String(obj.name ?? '').toLowerCase()}`
}

// True when `incoming` carries deep detail the existing row lacks.
function isDeeper(incoming, existing) {
  return Boolean((incoming.object_id && !existing.object_id) ||
    (incoming.open_url && !existing.open_url) ||
    ((incoming.capabilities?.length ?? 0) > (existing.capabilities?.length ?? 0)))
}

function foldOne(existing, incoming, scannedAt) {
  // Never let a scan clobber a created row's identity; refresh last_seen_at only.
  if (existing.source === 'created' && incoming.source === 'scanned') {
    const enriched = isDeeper(incoming, existing)
      ? { object_id: existing.object_id ?? incoming.object_id,
          open_url: existing.open_url ?? incoming.open_url,
          capabilities: existing.capabilities?.length ? existing.capabilities : incoming.capabilities }
      : {}
    return { ...existing, ...enriched, last_seen_at: scannedAt }
  }
  const deepFields = isDeeper(incoming, existing)
    ? { object_id: incoming.object_id, open_url: incoming.open_url, capabilities: incoming.capabilities, deep: true }
    : {}
  // Incoming wins on owner/type refresh, but captured_at stays as first-seen.
  return { ...existing, ...incoming, ...deepFields, captured_at: existing.captured_at, last_seen_at: scannedAt }
}

export function mergeObjects(inventory, incoming, opts) {
  const { scannedAt } = opts
  const byKey = new Map((inventory.objects ?? []).map((o) => [mergeKey(o), o]))
  for (const row of incoming ?? []) {
    const key = mergeKey(row)
    const existing = byKey.get(key)
    byKey.set(key, existing ? foldOne(existing, row, scannedAt) : { ...row, last_seen_at: scannedAt })
  }
  return { ...inventory, last_scanned_at: scannedAt, objects: [...byKey.values()] }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs`
Expected: PASS — all merge tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryMerge.mjs skills/strategy-object-inventory/scripts/test/inventoryMerge.test.mjs
git commit -m "feat(inventory): pure inventoryMerge (key, never-clobber-created, idempotent)"
```

---

## Task 4: Pure query core (`queryCore.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/queryCore.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/queryCore.test.mjs`

**Interfaces:**
- Produces: `queryCore(inventory: Inventory, filter: { keywords?: string, type?: string, feature?: string, limit?: number }) → InventoryObject[]`.
  - Filters by `type` (exact `object_type`), `feature` (exact membership in `feature_tags`), then ranks by deterministic token-overlap against `keywords` (tokens from `name + folder_path`), then applies `limit` (default 20).
  - Deterministic tie-break: higher overlap first, then ascending `name` (locale-independent `<`).
  - No `keywords` → no ranking; preserves input order; still applies `type`/`feature`/`limit`.
  - Pure — no I/O, no mutation.
- Produces: `tokenize(text: string) → string[]` (exported, lower-cased alphanumeric tokens) and `overlapScore(queryTokens, docTokens) → number`.

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/queryCore.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { queryCore, tokenize, overlapScore } from '../lib/queryCore.mjs'

const obj = (over) => ({
  name: 'x', object_type: 'report', folder_path: 'Shared Reports', feature_tags: [], ...over,
})
const inv = (objects) => ({ env: {}, objects })

describe('tokenize', () => {
  it('lower-cases and splits on non-alphanumerics', () => {
    expect(tokenize('Prompted Report - BCED_4819')).toEqual(['prompted', 'report', 'bced', '4819'])
  })
})

describe('overlapScore', () => {
  it('counts shared distinct tokens', () => {
    expect(overlapScore(['prompted', 'report'], ['prompted', 'report', 'extra'])).toBe(2)
    expect(overlapScore(['prompted'], ['nothing', 'here'])).toBe(0)
  })
})

describe('queryCore', () => {
  it('filters by type', () => {
    const out = queryCore(inv([obj({ name: 'a', object_type: 'report' }), obj({ name: 'b', object_type: 'dashboard' })]), { type: 'dashboard' })
    expect(out.map((o) => o.name)).toEqual(['b'])
  })

  it('filters by feature tag membership', () => {
    const out = queryCore(inv([obj({ name: 'a', feature_tags: ['BCED-4819'] }), obj({ name: 'b', feature_tags: ['X-1'] })]), { feature: 'BCED-4819' })
    expect(out.map((o) => o.name)).toEqual(['a'])
  })

  it('ranks by keyword token overlap, deterministic tie-break by name', () => {
    const out = queryCore(inv([
      obj({ name: 'zeta prompted report', folder_path: 'f' }),
      obj({ name: 'alpha report', folder_path: 'f' }),
      obj({ name: 'prompted report alpha', folder_path: 'f' }),
    ]), { keywords: 'prompted report' })
    expect(out[0].name).toBe('prompted report alpha')
    expect(out[1].name).toBe('zeta prompted report')
    expect(out[2].name).toBe('alpha report')
  })

  it('respects limit (default 20)', () => {
    const many = Array.from({ length: 25 }, (_, i) => obj({ name: `n${String(i).padStart(2, '0')}` }))
    expect(queryCore(inv(many), {})).toHaveLength(20)
    expect(queryCore(inv(many), { limit: 3 })).toHaveLength(3)
  })

  it('with no keywords preserves input order', () => {
    const out = queryCore(inv([obj({ name: 'b' }), obj({ name: 'a' })]), {})
    expect(out.map((o) => o.name)).toEqual(['b', 'a'])
  })

  it('does not mutate the inventory', () => {
    const i = inv([obj({ name: 'a' })])
    const snap = JSON.stringify(i)
    queryCore(i, { keywords: 'a' })
    expect(JSON.stringify(i)).toBe(snap)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/queryCore.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/queryCore.mjs`:

```javascript
// Pure: load -> filter -> deterministic token-overlap rank -> limit. No I/O.

const DEFAULT_LIMIT = 20

export function tokenize(text) {
  return String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

export function overlapScore(queryTokens, docTokens) {
  const docSet = new Set(docTokens)
  return new Set(queryTokens.filter((t) => docSet.has(t))).size
}

export function queryCore(inventory, filter) {
  const { keywords, type, feature, limit = DEFAULT_LIMIT } = filter ?? {}
  let rows = (inventory.objects ?? [])
    .filter((o) => (type ? o.object_type === type : true))
    .filter((o) => (feature ? (o.feature_tags ?? []).includes(feature) : true))

  if (keywords && keywords.trim() !== '') {
    const qTokens = tokenize(keywords)
    const scored = rows.map((o, idx) => ({
      o, idx, score: overlapScore(qTokens, tokenize(`${o.name} ${o.folder_path}`)),
    }))
    scored.sort((a, b) => (b.score - a.score) || (a.o.name < b.o.name ? -1 : a.o.name > b.o.name ? 1 : a.idx - b.idx))
    rows = scored.map((s) => s.o)
  }
  return rows.slice(0, limit)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/queryCore.test.mjs`
Expected: PASS — all query tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/queryCore.mjs skills/strategy-object-inventory/scripts/test/queryCore.test.mjs
git commit -m "feat(inventory): pure queryCore (filter + deterministic token-overlap rank)"
```

---

## Task 5: Pure result-to-inventory (`resultToInventory.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/resultToInventory.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/resultToInventory.test.mjs`

**Interfaces:**
- Produces: `resultToInventoryObject(result, context) → InventoryObject | null`.
  - `result` is a qa-browser-test created-object `result.json`: `{ object_name, status, location?, started_at?, completed_at? }`. (Schema confirmed at `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs` and `objectsManifest.mjs` — valid statuses include `'created'`.)
  - `context` supplies what `result.json` lacks: `{ objectType, folderPath, owner, project, runId, featureTags?, objectId?, openUrl?, capturedAt }`. (Type/folder come from the run's `objects_to_create.json` entry — see Task 7 sync-run.)
  - Returns `null` when `status !== 'created'` or `object_name` is missing.
  - Returns a `source:"created"` object with `created_by_run: runId`, `last_seen_at = capturedAt`, `deep` true iff an `object_id`/`open_url`/`capabilities` is present.
  - Pure — no I/O, no mutation.

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/resultToInventory.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { resultToInventoryObject } from '../lib/resultToInventory.mjs'

const ctx = {
  objectType: 'dashboard', folderPath: 'Shared Reports/BCED-4819', owner: 'mstr1',
  project: 'MicroStrategy Tutorial', runId: 'run-42', featureTags: ['BCED-4819'],
  capturedAt: '2026-06-22T00:00:00Z',
}

describe('resultToInventoryObject', () => {
  it('builds a source:"created" object from a created result', () => {
    const result = { object_name: 'QA-Foo', status: 'created', location: 'GUID-9', completed_at: '2026-06-22T00:01:00Z' }
    const obj = resultToInventoryObject(result, { ...ctx, objectId: 'GUID-9' })
    expect(obj).toEqual({
      name: 'QA-Foo',
      object_type: 'dashboard',
      object_id: 'GUID-9',
      folder_path: 'Shared Reports/BCED-4819',
      owner: 'mstr1',
      project: 'MicroStrategy Tutorial',
      capabilities: [],
      open_url: null,
      source: 'created',
      created_by_run: 'run-42',
      feature_tags: ['BCED-4819'],
      captured_at: '2026-06-22T00:00:00Z',
      last_seen_at: '2026-06-22T00:00:00Z',
      deep: true,
    })
  })

  it('returns null for non-created status', () => {
    expect(resultToInventoryObject({ object_name: 'QA-Foo', status: 'partial' }, ctx)).toBeNull()
    expect(resultToInventoryObject({ object_name: 'QA-Foo', status: 'failed' }, ctx)).toBeNull()
  })

  it('returns null when object_name is missing', () => {
    expect(resultToInventoryObject({ status: 'created' }, ctx)).toBeNull()
  })

  it('marks deep:false when no id/url/capabilities are known', () => {
    const obj = resultToInventoryObject({ object_name: 'QA-Bar', status: 'created' }, ctx)
    expect(obj.deep).toBe(false)
    expect(obj.object_id).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/resultToInventory.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/resultToInventory.mjs`:

```javascript
// Pure: a qa-browser-test created-object result.json + run context -> an inventory object.
// No I/O, no mutation.

export function resultToInventoryObject(result, context) {
  if (!result || result.status !== 'created' || !result.object_name) return null
  const { objectType, folderPath, owner, project, runId, featureTags, objectId, openUrl, capabilities, capturedAt } = context
  const caps = capabilities ?? []
  const id = objectId ?? null
  const url = openUrl ?? null
  return {
    name: result.object_name,
    object_type: objectType ?? 'other',
    object_id: id,
    folder_path: folderPath ?? null,
    owner: owner ?? null,
    project: project ?? null,
    capabilities: caps,
    open_url: url,
    source: 'created',
    created_by_run: runId ?? null,
    feature_tags: featureTags ?? [],
    captured_at: capturedAt,
    last_seen_at: capturedAt,
    deep: Boolean(id || url || caps.length),
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/resultToInventory.test.mjs`
Expected: PASS — all tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/resultToInventory.mjs skills/strategy-object-inventory/scripts/test/resultToInventory.test.mjs
git commit -m "feat(inventory): pure resultToInventory (Stage-5 result -> created object)"
```

---

## Task 6: Inventory store I/O boundary (`inventoryStore.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`

**Interfaces:**
- Consumes: `lib/json-io.mjs` if it exposes atomic helpers; otherwise use `node:fs/promises`. (Check `lib/json-io.mjs` first; this plan assumes plain `fs/promises` to avoid coupling.)
- Produces:
  - `inventoryPath(repoRoot, envId) → string` = `join(repoRoot, 'environments', envId, 'inventory.json')`.
  - `loadInventory(repoRoot, envId, seed) → Promise<Inventory>` — returns the parsed file, or a fresh `seed` inventory (deep-cloned) when the file is absent.
  - `saveInventory(repoRoot, envId, inventory) → Promise<void>` — `mkdir -p` the env dir, write pretty JSON + trailing newline (atomic temp+rename).
  - `emptyInventory(env) → Inventory` — `{ env, scan_roots: [], last_scanned_at: null, objects: [] }`.
- This is an **I/O-boundary** module — tested with a real temp dir (`mkdtempSync`), no mocks.

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inventoryPath, loadInventory, saveInventory, emptyInventory } from '../lib/inventoryStore.mjs'

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-store-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

describe('inventoryStore', () => {
  it('computes the canonical store path', () => {
    expect(inventoryPath('/repo', 'tec-l-1183620'))
      .toBe(join('/repo', 'environments', 'tec-l-1183620', 'inventory.json'))
  })

  it('loads the seed inventory when the file is absent', async () => {
    const seed = emptyInventory({ id: 'e1' })
    const inv = await loadInventory(repoRoot, 'e1', seed)
    expect(inv.objects).toEqual([])
    expect(inv.env.id).toBe('e1')
  })

  it('round-trips a saved inventory and writes a trailing newline', async () => {
    const inv = { ...emptyInventory({ id: 'e1' }), objects: [{ name: 'R1', folder_path: 'f' }] }
    await saveInventory(repoRoot, 'e1', inv)
    const p = inventoryPath(repoRoot, 'e1')
    expect(existsSync(p)).toBe(true)
    expect(readFileSync(p, 'utf8').endsWith('\n')).toBe(true)
    const reloaded = await loadInventory(repoRoot, 'e1', emptyInventory({ id: 'e1' }))
    expect(reloaded.objects[0].name).toBe('R1')
  })

  it('does not return a reference to the seed (deep clone)', async () => {
    const seed = emptyInventory({ id: 'e1' })
    const inv = await loadInventory(repoRoot, 'e1', seed)
    inv.objects.push({ name: 'x' })
    expect(seed.objects).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs`:

```javascript
// I/O boundary: read/write environments/<env-id>/inventory.json. Atomic write.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { join, dirname } from 'node:path'

export function inventoryPath(repoRoot, envId) {
  return join(repoRoot, 'environments', envId, 'inventory.json')
}

export function emptyInventory(env) {
  return { env, scan_roots: [], last_scanned_at: null, objects: [] }
}

export async function loadInventory(repoRoot, envId, seed) {
  const p = inventoryPath(repoRoot, envId)
  try {
    return JSON.parse(await readFile(p, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return structuredClone(seed)
    throw err
  }
}

export async function saveInventory(repoRoot, envId, inventory) {
  const p = inventoryPath(repoRoot, envId)
  await mkdir(dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  await writeFile(tmp, `${JSON.stringify(inventory, null, 2)}\n`, 'utf8')
  await rename(tmp, p)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs`
Expected: PASS — all store tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/inventoryStore.mjs skills/strategy-object-inventory/scripts/test/inventoryStore.test.mjs
git commit -m "feat(inventory): inventoryStore I/O boundary (atomic load/save)"
```

---

## Task 7: Verb orchestration — `record` & `sync-run` (`verbs.mjs`)

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/verbs.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/verbs.test.mjs`

**Interfaces:**
- Consumes: `inventoryStore` (Task 6), `inventoryMerge` (Task 3), `resultToInventory` (Task 5), `queryCore` (Task 4).
- Produces (all I/O-orchestration, async):
  - `recordVerb({ repoRoot, envId, object, scannedAt }) → Promise<{ written: boolean }>` — loads, `mergeObjects` the single object, saves. Idempotent (merge key).
  - `queryVerb({ repoRoot, envId, filter }) → Promise<InventoryObject[]>` — loads (seed = empty), returns `queryCore` output. Read-only.
  - `syncRunVerb({ repoRoot, envId, runDir, scannedAt }) → Promise<{ added: number }>` — reads `runDir/objects_to_create.json` (for type/folder context per object) and each `runDir/objects/<name>/result.json`, builds `created` objects via `resultToInventoryObject`, merges them all, saves. Idempotent.
- `syncRunVerb` resolves per-object context: it matches each `result.json` `object_name` to its `objects_to_create.json` entry to pull `object_type` and `target_location`/`target_path` (the design's `folder_path`). Missing entries fall back to `objectType:'other'`, `folderPath:null`.
- This is an **I/O-boundary** task — tested over real temp dirs with a fixture run dir.

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/verbs.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb, queryVerb, syncRunVerb } from '../lib/verbs.mjs'

let repoRoot
const AT = '2026-06-22T00:00:00Z'
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-verbs-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const createdObj = (over = {}) => ({
  name: 'QA-Foo', object_type: 'dashboard', object_id: 'G1', folder_path: 'Shared Reports/BCED-4819',
  owner: 'mstr1', project: 'P', capabilities: [], open_url: null, source: 'created',
  created_by_run: 'run-1', feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: true, ...over,
})

describe('recordVerb', () => {
  it('appends a created object and is idempotent', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj(), scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj(), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].source).toBe('created')
  })
})

describe('queryVerb', () => {
  it('returns [] for an env with no inventory file', async () => {
    expect(await queryVerb({ repoRoot, envId: 'missing', filter: {} })).toEqual([])
  })
})

describe('syncRunVerb', () => {
  it('backfills created objects from a run dir, joining type/folder from objects_to_create.json', async () => {
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'objects', 'QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'QA-Foo', object_type: 'dashboard', target_location: '/Shared Reports/BCED-4819/' }],
      standalone_files: [],
    }))
    writeFileSync(join(runDir, 'objects', 'QA-Foo', 'result.json'), JSON.stringify({
      object_name: 'QA-Foo', status: 'created', location: 'G1',
    }))
    const res = await syncRunVerb({ repoRoot, envId: 'e1', runDir, scannedAt: AT })
    expect(res.added).toBe(1)
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out[0].object_type).toBe('dashboard')
    expect(out[0].folder_path).toBe('/Shared Reports/BCED-4819/')
    expect(out[0].source).toBe('created')
  })

  it('skips non-created results and is idempotent', async () => {
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'objects', 'QA-Bad'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
    writeFileSync(join(runDir, 'objects', 'QA-Bad', 'result.json'), JSON.stringify({ object_name: 'QA-Bad', status: 'failed' }))
    const res = await syncRunVerb({ repoRoot, envId: 'e1', runDir, scannedAt: AT })
    expect(res.added).toBe(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/verbs.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/verbs.mjs`:

```javascript
// I/O orchestration for record / query / sync-run. Wires store + pure cores.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { loadInventory, saveInventory, emptyInventory } from './inventoryStore.mjs'
import { mergeObjects } from './inventoryMerge.mjs'
import { queryCore } from './queryCore.mjs'
import { resultToInventoryObject } from './resultToInventory.mjs'

async function readJsonOr(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return fallback
    throw e
  }
}

export async function recordVerb({ repoRoot, envId, object, scannedAt }) {
  const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
  const merged = mergeObjects(inv, [object], { scannedAt })
  await saveInventory(repoRoot, envId, merged)
  return { written: true }
}

export async function queryVerb({ repoRoot, envId, filter }) {
  const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
  return queryCore(inv, filter)
}

function contextIndex(manifest) {
  const entries = [...(manifest.strategy_objects ?? []), ...(manifest.standalone_files ?? [])]
  return new Map(entries.map((e) => [e.name, {
    objectType: e.object_type ?? 'other',
    folderPath: e.target_location ?? e.target_path ?? null,
  }]))
}

export async function syncRunVerb({ repoRoot, envId, runDir, scannedAt }) {
  const manifest = await readJsonOr(join(runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const ctxByName = contextIndex(manifest)
  const objectsDir = join(runDir, 'objects')
  const names = await readdir(objectsDir).catch((e) => { if (e.code === 'ENOENT') return []; throw e })
  const built = []
  for (const name of names) {
    const result = await readJsonOr(join(objectsDir, name, 'result.json'), null)
    if (!result) continue
    const ctx = ctxByName.get(result.object_name) ?? { objectType: 'other', folderPath: null }
    const obj = resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null, capturedAt: scannedAt,
    })
    if (obj) built.push(obj)
  }
  const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
  await saveInventory(repoRoot, envId, mergeObjects(inv, built, { scannedAt }))
  return { added: built.length }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/verbs.test.mjs`
Expected: PASS — all verb tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/verbs.mjs skills/strategy-object-inventory/scripts/test/verbs.test.mjs
git commit -m "feat(inventory): record/query/sync-run verb orchestration"
```

---

## Task 8: Browser scan adapter (`scanAdapter.mjs`) with `BROWSER_CAPTURE_UNAVAILABLE`

**Files:**
- Create: `skills/strategy-object-inventory/scripts/lib/scanAdapter.mjs`
- Test: `skills/strategy-object-inventory/scripts/test/scanAdapter.test.mjs`

**Interfaces:**
- Produces:
  - `class BrowserCaptureUnavailableError extends Error` with `.code = 'BROWSER_CAPTURE_UNAVAILABLE'`.
  - `assertBrowserAvailable(env) → void` — throws `BrowserCaptureUnavailableError` when the playwright-cli binary / required env is absent. `env` defaults to `process.env`; gate is `env.STRATEGY_OBJECT_INVENTORY_BROWSER === '1'` OR a resolvable `playwright-cli` (interface-level — the real check is a `which playwright-cli`-style probe at the edge).
  - `async scanRoots({ scanRoots, surface, login, deep }) → Promise<Row[]>` — the surface-agnostic browser walk. v1 body: call `assertBrowserAvailable()` first (so the CLI's guard fires deterministically), then drive `strategy-test` login + folder enumeration, returning raw rows `{ name, type, owner, folder_path, object_id?, open_url?, capabilities? }`. The walk itself is sketched at the interface level; the **guard and signature are concrete** because the subprocess smoke test (Task 9) depends on them.
- **Important:** the adapter never writes files and never imports the pure cores — it only returns raw rows. Browser fragility is fully contained here.

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/scanAdapter.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { assertBrowserAvailable, BrowserCaptureUnavailableError } from '../lib/scanAdapter.mjs'

describe('assertBrowserAvailable', () => {
  it('throws BROWSER_CAPTURE_UNAVAILABLE when the browser gate is off', () => {
    let err
    try { assertBrowserAvailable({ STRATEGY_OBJECT_INVENTORY_BROWSER: '0' }) } catch (e) { err = e }
    expect(err).toBeInstanceOf(BrowserCaptureUnavailableError)
    expect(err.code).toBe('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('does not throw when the gate is explicitly enabled', () => {
    expect(() => assertBrowserAvailable({ STRATEGY_OBJECT_INVENTORY_BROWSER: '1' })).not.toThrow()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/scanAdapter.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-object-inventory/scripts/lib/scanAdapter.mjs`:

```javascript
// I/O edge: surface-agnostic browser walk via strategy-test. Returns RAW rows only.
// Browser fragility is contained here; pure parsing/merging happen elsewhere.

export class BrowserCaptureUnavailableError extends Error {
  constructor(message = 'browser capture unavailable') {
    super(message)
    this.name = 'BrowserCaptureUnavailableError'
    this.code = 'BROWSER_CAPTURE_UNAVAILABLE'
  }
}

// v1 gate: an explicit opt-in env var so scan never half-runs in CI/headless contexts
// and the CLI exits cleanly with the documented code. A real deployment can extend this
// to probe for a resolvable `playwright-cli` binary.
export function assertBrowserAvailable(env = process.env) {
  if (env.STRATEGY_OBJECT_INVENTORY_BROWSER !== '1') {
    throw new BrowserCaptureUnavailableError(
      'set STRATEGY_OBJECT_INVENTORY_BROWSER=1 and ensure playwright-cli + strategy-test are available to run a scan',
    )
  }
}

/**
 * Walk each scan root on the chosen surface and return raw rows.
 * Surface-agnostic: `surface` ∈ 'bi_web' (default) | 'library'. Login slot per design (mstr1).
 * @returns {Promise<Array<{name,type,owner,folder_path,object_id?,open_url?,capabilities?}>>}
 */
export async function scanRoots({ scanRoots, surface = 'bi_web', login, deep = false } = {}) {
  assertBrowserAvailable()
  // INTERFACE SKETCH (implemented against strategy-test interaction-skills at execution time):
  //  1. Bootstrap shared playwright-cli session (interaction-skills/named-session.md).
  //  2. Login as `mstr1` via interaction-skills/login.md using the BI Web (mstrWeb) slot.
  //  3. For each root: navigate, enumerate rows (name+type+owner), recurse when recursive:true.
  //  4. When deep:true, open each object to capture object_id/open_url/capabilities.
  // Returns raw rows; callers normalize via scanParser + merge via inventoryMerge.
  throw new BrowserCaptureUnavailableError('scanRoots browser walk not wired in this environment')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/scanAdapter.test.mjs`
Expected: PASS — both adapter guard tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/lib/scanAdapter.mjs skills/strategy-object-inventory/scripts/test/scanAdapter.test.mjs
git commit -m "feat(inventory): scan adapter with BROWSER_CAPTURE_UNAVAILABLE guard"
```

---

## Task 9: CLI entry (`cli.mjs`) + `run.sh` + subprocess smoke test

**Files:**
- Create: `skills/strategy-object-inventory/scripts/cli.mjs`
- Create: `skills/strategy-object-inventory/scripts/run.sh`
- Test: `skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs`

**Interfaces:**
- Consumes: `verbs.mjs` (Task 7), `scanAdapter.mjs` (Task 8), `scanParser.mjs` (Task 2), `inventoryStore`/`inventoryMerge` (Tasks 6/3), `lib/env-id.mjs` (Task 1).
- Produces: a CLI with a `main` guard (`if (import.meta.url === \`file://${process.argv[1]}\`)`), `parseArgs(argv)` (exported for unit testing), and verb dispatch:
  - `query --env-id X [--keywords k] [--type t] [--feature f] [--limit n]` → prints JSON array to stdout.
  - `scan [--env-id X] [--root path]... [--deep]` → walks + merges; on `BROWSER_CAPTURE_UNAVAILABLE` prints a message to stderr and exits `3`.
  - `record --env-id X --json '<object>'` → upsert.
  - `sync-run <runDir> [--env-id X]` → backfill.
- env-id resolution: `--env-id` wins; otherwise derive via `envIdFromUrl(process.env.QA_BI_DEFAULT_URL ?? QA_LIBRARY_DEFAULT_URL)`.
- The smoke test invokes `cli.mjs scan` via `spawnSync` with the browser gate OFF and asserts exit code `3` + the `BROWSER_CAPTURE_UNAVAILABLE` token on stderr (proves the main guard fires + arg parsing + clean failure without a live browser).

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: SCRIPTS_DIR, encoding: 'utf8',
    env: { ...process.env, STRATEGY_OBJECT_INVENTORY_BROWSER: '0', ...env },
  })
}

describe('cli.mjs scan (subprocess smoke)', () => {
  it('exits 3 with BROWSER_CAPTURE_UNAVAILABLE when the browser is unavailable', () => {
    const r = run(['scan', '--env-id', 'tec-l-1183620'])
    expect(r.status).toBe(3)
    expect(`${r.stderr}`).toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('prints usage and exits 2 on an unknown verb', () => {
    const r = run(['frobnicate'])
    expect(r.status).toBe(2)
    expect(`${r.stderr}`).toMatch(/usage/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs`
Expected: FAIL — `cli.mjs` not found (spawn error / non-3 status).

- [ ] **Step 3: Write the CLI and run.sh**

Create `skills/strategy-object-inventory/scripts/cli.mjs`:

```javascript
#!/usr/bin/env node
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { envIdFromUrl } from '../../../lib/env-id.mjs'
import { recordVerb, queryVerb, syncRunVerb } from './lib/verbs.mjs'
import { scanRoots, BrowserCaptureUnavailableError } from './lib/scanAdapter.mjs'
import { parseScanRows } from './lib/scanParser.mjs'
import { loadInventory, saveInventory, emptyInventory } from './lib/inventoryStore.mjs'
import { mergeObjects } from './lib/inventoryMerge.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

export function parseArgs(argv) {
  const [verb, ...rest] = argv
  const flags = {}
  const positionals = []
  const roots = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === '--deep') flags.deep = true
    else if (a === '--root') roots.push(rest[++i])
    else if (a.startsWith('--')) flags[a.slice(2)] = rest[++i]
    else positionals.push(a)
  }
  return { verb, flags, roots, positionals }
}

function resolveRepoRoot() {
  return process.env.QA_SKILLS_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
}

function resolveEnvId(flags) {
  if (flags['env-id']) return flags['env-id']
  const url = process.env.QA_BI_DEFAULT_URL ?? process.env.QA_LIBRARY_DEFAULT_URL
  if (!url) throw new Error('cannot resolve env-id: pass --env-id or set QA_BI_DEFAULT_URL')
  return envIdFromUrl(url)
}

function usage() {
  return [
    'Usage: cli.mjs <verb> [flags]',
    '  query  --env-id X [--keywords k] [--type t] [--feature f] [--limit n]',
    '  scan   [--env-id X] [--root path]... [--deep]',
    '  record --env-id X --json \'<inventory-object-json>\'',
    '  sync-run <runDir> [--env-id X]',
  ].join('\n')
}

async function main(argv) {
  const { verb, flags, roots, positionals } = parseArgs(argv)
  const repoRoot = resolveRepoRoot()
  const nowIso = new Date().toISOString()

  if (verb === 'query') {
    const envId = resolveEnvId(flags)
    const out = await queryVerb({ repoRoot, envId, filter: {
      keywords: flags.keywords, type: flags.type, feature: flags.feature,
      limit: flags.limit ? Number(flags.limit) : undefined,
    } })
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
    return 0
  }
  if (verb === 'record') {
    const envId = resolveEnvId(flags)
    await recordVerb({ repoRoot, envId, object: JSON.parse(flags.json), scannedAt: nowIso })
    return 0
  }
  if (verb === 'sync-run') {
    const runDir = positionals[0]
    if (!runDir) { process.stderr.write('sync-run requires <runDir>\n'); return 2 }
    const envId = resolveEnvId(flags)
    const res = await syncRunVerb({ repoRoot, envId, runDir, scannedAt: nowIso })
    process.stdout.write(`synced ${res.added} created object(s)\n`)
    return 0
  }
  if (verb === 'scan') {
    const envId = resolveEnvId(flags)
    const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
    const scanRootsList = roots.length ? roots.map((path) => ({ path, recursive: true })) : (inv.scan_roots ?? [])
    const rawRows = await scanRoots({ scanRoots: scanRootsList, deep: Boolean(flags.deep) })
    const parsed = parseScanRows(rawRows, { project: inv.env?.project ?? null, scannedAt: nowIso })
    await saveInventory(repoRoot, envId, mergeObjects(inv, parsed, { scannedAt: nowIso }))
    process.stdout.write(`scanned ${parsed.length} object(s) into env ${envId}\n`)
    return 0
  }
  process.stderr.write(`${usage()}\n`)
  return 2
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      if (err instanceof BrowserCaptureUnavailableError || err.code === 'BROWSER_CAPTURE_UNAVAILABLE') {
        process.stderr.write(`BROWSER_CAPTURE_UNAVAILABLE: ${err.message}\n`)
        process.exit(3)
      }
      process.stderr.write(`${err.message}\n`)
      process.exit(1)
    })
}
```

Create `skills/strategy-object-inventory/scripts/run.sh`:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  node "${SCRIPT_DIR}/cli.mjs" 2>&1 | sed -n '1,8p' || true
  exit 0
fi

# Forward to the Node CLI — argv parsing + verb dispatch live there for testability.
node "${SCRIPT_DIR}/cli.mjs" "$@"
```

- [ ] **Step 4: Make run.sh executable and run the smoke test**

```bash
chmod +x skills/strategy-object-inventory/scripts/run.sh
npx vitest run skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs
```
Expected: PASS — `scan` exits 3 with `BROWSER_CAPTURE_UNAVAILABLE`; unknown verb exits 2 with usage.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-object-inventory/scripts/cli.mjs skills/strategy-object-inventory/scripts/run.sh skills/strategy-object-inventory/scripts/test/cli.smoke.test.mjs
git commit -m "feat(inventory): CLI entry (scan/query/record/sync-run) + run.sh + smoke test"
```

---

## Task 10: SKILL.md for `strategy-object-inventory`

**Files:**
- Create: `skills/strategy-object-inventory/SKILL.md`

**Interfaces:**
- Produces: the skill manifest. Frontmatter mirrors `skills/qa-plan-gap-miner/SKILL.md` (name/description/version/command). `command: bash skills/strategy-object-inventory/scripts/run.sh`.

- [ ] **Step 1: Write SKILL.md**

Create `skills/strategy-object-inventory/SKILL.md`:

```markdown
---
name: strategy-object-inventory
description: Owns a committed, env-keyed inventory of reusable test objects at environments/<env-id>/inventory.json. CLI verbs scan (browser walk via strategy-test) / query (pure read API with deterministic token-overlap ranking) / record (idempotent upsert) / sync-run (backfill created objects from a qa-browser-test run). Consumers query it so QA reuses existing objects instead of re-creating them.
version: 0.1.0
command: bash skills/strategy-object-inventory/scripts/run.sh
---

# strategy-object-inventory

Single owner/writer of `environments/<env-id>/inventory.json`. `env-id` = first host
label of the env URL (e.g. `tec-l-1183620`), overridable with `--env-id`.

## Verbs

| Verb | Purpose |
|---|---|
| `scan [--env-id X] [--root path]... [--deep]` | Browser-walk the configured `scan_roots` (login as `mstr1`, BI Web `mstrWeb` by default) and merge results. `--deep` opens each object for ids/capabilities. Requires `STRATEGY_OBJECT_INVENTORY_BROWSER=1` + playwright-cli + strategy-test; otherwise exits `3` (`BROWSER_CAPTURE_UNAVAILABLE`). |
| `query --env-id X [--keywords k] [--type t] [--feature f] [--limit n]` | Pure, fast read API (no browser). Prints a JSON array. Deterministic token-overlap ranking. |
| `record --env-id X --json '<object>'` | Idempotent single-object upsert on merge key `(folder_path, name)`. |
| `sync-run <runDir> [--env-id X]` | Backfill `created` objects from a finished qa-browser-test run's `objects/*/result.json`. Idempotent. |

## Store

Repo-root `environments/<env-id>/inventory.json` (committed, diffable). Merge key
`(folder_path, name)` case-insensitive. v1 adds/updates only — never auto-deletes;
`source:"created"` rows are never clobbered by a scan. `last_seen_at` is recorded so an
opt-in `--prune` can come later.

## Consumers

- `qa-plan-orchestrator` Phase 7 — seeds matches into `objects_to_create.json`.
- `qa-browser-test` — Stage 2 seed / Stage 3 advisory context / Stage 5 best-effort `record` hook (opt-out `QA_OBJECT_INVENTORY_SYNC=0`).
- `strategy-test` — Topic-Map line so scenario executors resolve "an existing X" to a concrete object.

## Telemetry (run last)

After completing this skill's workflow, record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "strategy-object-inventory" "success" 2>/dev/null || true
```

Replace `success` with `error` on failure, `unknown` if unsure. Fire-and-forget, opt-in, never blocks.
```

- [ ] **Step 2: Verify the skill runs end-to-end (query path, no browser)**

```bash
mkdir -p environments/tec-l-1183620
printf '%s\n' '{"env":{"id":"tec-l-1183620"},"scan_roots":[],"last_scanned_at":null,"objects":[{"name":"Normal report - bxu","object_type":"report","object_id":null,"folder_path":"Shared Reports/BCED-4819","owner":"bxu","project":"MicroStrategy Tutorial","capabilities":[],"open_url":null,"source":"scanned","created_by_run":null,"feature_tags":["BCED-4819"],"captured_at":"2026-06-22T00:00:00Z","last_seen_at":"2026-06-22T00:00:00Z","deep":false}]}' > environments/tec-l-1183620/inventory.json
bash skills/strategy-object-inventory/scripts/run.sh query --env-id tec-l-1183620 --feature BCED-4819
```
Expected: prints a JSON array containing the `Normal report - bxu` object. Then remove the scratch file: `rm -rf environments/tec-l-1183620` (the real store is committed by a scan, not this smoke).

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-object-inventory/SKILL.md
git commit -m "feat(inventory): SKILL.md for strategy-object-inventory"
```

---

## Task 11: qa-plan-orchestrator Phase 7 — inventory seed block builder

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/inventorySeedBlock.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/inventorySeedBlock.test.mjs`

**Interfaces:**
- Produces: `buildInventorySeedBlock(matches: InventoryObject[]) → string`. Returns `''` when `matches` is empty. Otherwise returns a `## Existing Objects (inventory)` markdown block whose body is a JSON array of seed entries shaped `{ source: "inventory", name, object_type, folder_path, object_id }`, plus a one-line instruction telling the classifier to treat each as `created:true, reused_from_inventory:true`.
- Pure — no I/O, no mutation.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/inventorySeedBlock.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildInventorySeedBlock } from '../lib/inventorySeedBlock.mjs'

describe('buildInventorySeedBlock', () => {
  it('returns empty string for no matches', () => {
    expect(buildInventorySeedBlock([])).toBe('')
  })

  it('emits a ## Existing Objects (inventory) block with source:"inventory" entries', () => {
    const block = buildInventorySeedBlock([
      { name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' },
    ])
    expect(block).toContain('## Existing Objects (inventory)')
    expect(block).toContain('"source": "inventory"')
    expect(block).toContain('"name": "QA-Foo"')
    expect(block).toContain('reused_from_inventory')
  })

  it('does not mutate the matches array', () => {
    const m = [{ name: 'X', object_type: 'report', folder_path: 'f', object_id: null }]
    const snap = JSON.stringify(m)
    buildInventorySeedBlock(m)
    expect(JSON.stringify(m)).toBe(snap)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/inventorySeedBlock.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `skills/qa-plan-orchestrator/scripts/lib/inventorySeedBlock.mjs`:

```javascript
// Pure: build the "## Existing Objects (inventory)" seed block for the qa-dep-classifier prompt.
// Empty input -> empty string (callers append only when non-empty). No I/O.

export function buildInventorySeedBlock(matches) {
  if (!matches || matches.length === 0) return ''
  const entries = matches.map((m) => ({
    source: 'inventory',
    name: m.name,
    object_type: m.object_type,
    folder_path: m.folder_path,
    object_id: m.object_id ?? null,
  }))
  return [
    '',
    '## Existing Objects (inventory)',
    '',
    'These objects already exist in the test environment. For any fixture an existing object',
    'satisfies, emit it with `created: true` and `reused_from_inventory: true`, preserving its',
    '`folder_path`/`object_id` — do NOT add it to the creation work. You still decide whether each',
    'existing object actually satisfies a needed fixture.',
    '',
    '```json',
    JSON.stringify(entries, null, 2),
    '```',
  ].join('\n')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/inventorySeedBlock.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/inventorySeedBlock.mjs skills/qa-plan-orchestrator/scripts/test/inventorySeedBlock.test.mjs
git commit -m "feat(orchestrator): pure inventory seed-block builder for Phase 7"
```

---

## Task 12: Wire inventory seed block into `buildDepClassifierPrompt`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs`

**Interfaces:**
- Consumes: `buildInventorySeedBlock` (Task 11), `queryVerb` from `skills/strategy-object-inventory/scripts/lib/verbs.mjs` (Task 7), `envIdFromUrl` (Task 1).
- Modifies: `buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches })` — gains an optional `inventoryMatches` array (default `[]`); when non-empty it appends `buildInventorySeedBlock(inventoryMatches)` to the prompt. **Signature stays backward-compatible** (existing single-arg callers behave identically).
- `defaultClassifyViaAgent` resolves matches best-effort: derive env-id from `process.env.QA_BI_DEFAULT_URL`/`QA_LIBRARY_DEFAULT_URL`, call `queryVerb({ repoRoot, envId, filter: { feature: featureId } })`, swallow any error to `[]` (a missing inventory never breaks Phase 7).

**Reference — current `buildDepClassifierPrompt` body** (`objectsManifestEmitter.mjs:54-74`) returns an array joined by `\n`; the new block is appended as a single string after the existing closing line `'At the very end of your response message ...'`.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt } from '../lib/objectsManifestEmitter.mjs'

const baseArgs = { planPath: '/p/plan.md', outputPath: '/p/objects_to_create.json', featureId: 'BCED-4819' }

describe('buildDepClassifierPrompt — inventory seed', () => {
  it('omits the inventory block when there are no matches', () => {
    const prompt = buildDepClassifierPrompt(baseArgs)
    expect(prompt).not.toContain('## Existing Objects (inventory)')
  })

  it('appends the inventory block when matches are provided', () => {
    const prompt = buildDepClassifierPrompt({
      ...baseArgs,
      inventoryMatches: [{ name: 'QA-Foo', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' }],
    })
    expect(prompt).toContain('## Existing Objects (inventory)')
    expect(prompt).toContain('"name": "QA-Foo"')
    // original contract preserved
    expect(prompt).toContain('`strategy_objects`')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs`
Expected: FAIL — `buildDepClassifierPrompt` ignores `inventoryMatches`; second assertion fails.

- [ ] **Step 3: Edit `buildDepClassifierPrompt` and the default classifier**

In `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`:

1. Add to the import block at the top (after the existing imports on line 4):

```javascript
import { buildInventorySeedBlock } from './inventorySeedBlock.mjs'
import { envIdFromUrl } from '../../../../lib/env-id.mjs'
import { queryVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'
```

2. Replace the `buildDepClassifierPrompt` signature + return (lines 54-74) with:

```javascript
export function buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches = [] }) {
  const base = [
    'Read the QA plan and emit the test-dependency manifest as a single JSON file.',
    '',
    `Feature ID: ${featureId}`,
    `Input plan (read this): ${planPath}`,
    `Output file (write valid JSON here): ${outputPath}`,
    '',
    "Analyze the plan's `## Pre-Requisites` section and every scenario. Emit JSON with two arrays:",
    '- `standalone_files`: files scenarios import, upload, or read (csv, xlsx, txt, ...).',
    '- `strategy_objects`: platform objects that must exist before execution (reports, dashboards, applications, users, prompts, ...).',
    '',
    'Rules:',
    '- Use the fixture names declared in `## Pre-Requisites` verbatim as each object\'s `name`.',
    '- Every entry lists the consuming `scenarios` by id; `created` is always `false`; `env_info` is always `{}` for strategy objects.',
    '- Only include items the plan actually references — do not invent extras. Empty arrays are valid.',
    `- Write ONLY valid JSON to ${outputPath} — no markdown, no commentary.`,
    '',
    'At the very end of your response message (not the JSON file), append a `## Usage` section with token counts (record 0 if unavailable).',
  ].join('\n')
  return base + buildInventorySeedBlock(inventoryMatches)
}
```

3. In `defaultClassifyViaAgent`, replace the `const prompt = buildDepClassifierPrompt({ planPath, outputPath, featureId })` line (line 81) with:

```javascript
  const inventoryMatches = await resolveInventoryMatches(featureId)
  const prompt = buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches })
```

4. Add this helper above `defaultClassifyViaAgent`:

```javascript
// Best-effort inventory lookup for Phase 7. A missing/disabled inventory must never break the
// classifier — any error degrades to no matches (Form B / fresh emit as today).
async function resolveInventoryMatches(featureId) {
  try {
    const url = process.env.QA_BI_DEFAULT_URL ?? process.env.QA_LIBRARY_DEFAULT_URL
    if (!url) return []
    const envId = envIdFromUrl(url)
    const repoRoot = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
    return await queryVerb({ repoRoot, envId, filter: { feature: featureId } })
  } catch {
    return []
  }
}
```

5. Add `import { execSync } from 'node:child_process'` to the imports if not already present.

- [ ] **Step 4: Run the test + the existing emitter suite to verify no regression**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs
npx vitest run skills/qa-plan-orchestrator/scripts/test/ -t "buildDepClassifierPrompt"
```
Expected: PASS — new inventory tests pass; any pre-existing `buildDepClassifierPrompt` tests still pass (backward-compatible signature).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.inventory.test.mjs
git commit -m "feat(orchestrator): seed inventory matches into Phase 7 dep-classifier prompt"
```

---

## Task 13: qa-dep-classifier `source:"inventory"` rule

**Files:**
- Modify: `.claude/agents/qa-dep-classifier.agent.md` (authoritative — this is the only file that currently exists for this agent)
- Create: `.github/agents/qa-dep-classifier.agent.md` (copilot mirror — see Judgment Call 5; `.github/agents/` already mirrors many agents but NOT this one yet)

**Interfaces:**
- Adds one additive rule to the agent's audit-and-enrich numbered list. The list in `.claude/agents/qa-dep-classifier.agent.md` currently ends at item **5** (`5. Output only valid JSON.`, line 91) — the new rule becomes item **6**, inserted BEFORE that final "Output only valid JSON" line so it stays inside the audit-and-enrich block (re-number the old `5.` to `6.` and make the inventory rule the new `5.`, OR append as item `6` after `5. Output only valid JSON` — either keeps the list sequential; the test only asserts the tokens are present).
- A seed/prompt entry with `source: "inventory"` (or appearing under a `## Existing Objects (inventory)` block) is re-emitted with `created: true`, `reused_from_inventory: true`, preserving its `folder_path`/`object_id`, and is NOT added to creation work. No-match behavior is unchanged.
- No code test for an agent markdown file; validation is a grep assertion in a bash test (so the rule text cannot silently regress).
- Test: `tests/bash/qa-dep-classifier-inventory-rule.bats`

- [ ] **Step 1: Write the failing bash test**

Create `tests/bash/qa-dep-classifier-inventory-rule.bats`:

```bash
#!/usr/bin/env bats

@test "qa-dep-classifier (.claude) documents the source:inventory rule" {
  run grep -q 'source.*inventory' .claude/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
  run grep -q 'reused_from_inventory' .claude/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
}

@test "qa-dep-classifier (.github) mirror carries the source:inventory rule" {
  run grep -q 'reused_from_inventory' .github/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
}
```

- [ ] **Step 2: Run the bash test to verify it fails**

Run: `bats tests/bash/qa-dep-classifier-inventory-rule.bats`
Expected: FAIL — `reused_from_inventory` not present (and `.github` mirror does not exist yet).

- [ ] **Step 3: Add the rule to `.claude/agents/qa-dep-classifier.agent.md` and create the `.github` mirror**

First, in `.claude/agents/qa-dep-classifier.agent.md`, inside the audit-and-enrich numbered list, just before `5. Output only valid JSON.` (line 91), insert this as the new item `5.` and renumber the old item `5` to `6.`:

```markdown
5. A seed entry whose `source` is `"inventory"` (e.g. one listed under a `## Existing Objects (inventory)` block) refers to an object that ALREADY EXISTS. Re-emit it with `created: true` and `reused_from_inventory: true`, preserving its `folder_path` and `object_id`. Do NOT add it to the creation work. You still decide, with both the plan and the inventory in context, whether the existing object actually satisfies a needed fixture; if it does not, ignore it and emit the needed fixture normally.
6. Output only valid JSON.
```

Then create the copilot mirror so Claude Code and Copilot stay in parity (per CLAUDE.md "Spawn Subagent Pattern"):

```bash
cp .claude/agents/qa-dep-classifier.agent.md .github/agents/qa-dep-classifier.agent.md
```

- [ ] **Step 4: Run the bash test to verify it passes**

Run: `bats tests/bash/qa-dep-classifier-inventory-rule.bats`
Expected: PASS — both files contain the rule.

- [ ] **Step 5: Commit**

```bash
git add .claude/agents/qa-dep-classifier.agent.md .github/agents/qa-dep-classifier.agent.md tests/bash/qa-dep-classifier-inventory-rule.bats
git commit -m "feat(dep-classifier): source:inventory -> created:true,reused_from_inventory:true rule"
```

---

## Task 14: qa-browser-test Stage 5 best-effort `record` hook

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/inventorySyncHook.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs:143-148`
- Test: `skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs`

**Interfaces:**
- Produces: `async maybeRecordToInventory({ runDir, unitId, result, repoRoot, env }) → Promise<{ recorded: boolean, reason?: string }>`.
  - No-op (returns `{ recorded:false, reason:'disabled' }`) when `env.QA_OBJECT_INVENTORY_SYNC === '0'`.
  - No-op when `result.status !== 'created'`.
  - Resolves env-id via `envIdFromUrl(env.QA_BI_DEFAULT_URL ?? env.QA_LIBRARY_DEFAULT_URL)`; if no URL, returns `{ recorded:false, reason:'no-env-url' }`.
  - Reads `runDir/objects_to_create.json` for the object's type/folder context, builds a created object via `resultToInventoryObject`, calls `recordVerb`. Returns `{ recorded:true }`.
  - **Best-effort:** any thrown error is caught and returned as `{ recorded:false, reason: err.message }` — NEVER rethrows.
- The hook in `atomicUnitCommit.mjs` calls it inside a `try/catch` that only `console.warn`s, after `appendObjectEndEvent` (line 145), gated on `kind === 'object'`. A failure here must not change the commit's return value.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { maybeRecordToInventory } from '../lib/inventorySyncHook.mjs'

let repoRoot, runDir
beforeEach(() => {
  repoRoot = mkdtempSync(join(tmpdir(), 'inv-hook-'))
  runDir = join(repoRoot, 'run')
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', object_type: 'dashboard', target_location: '/Shared Reports/BCED-4819/' }],
    standalone_files: [],
  }))
})
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const env = (over = {}) => ({ QA_BI_DEFAULT_URL: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategy', ...over })

describe('maybeRecordToInventory', () => {
  it('records a created object and writes the env inventory', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created', location: 'G1' },
      repoRoot, env: env(),
    })
    expect(res.recorded).toBe(true)
    expect(existsSync(join(repoRoot, 'environments', 'tec-l-1183620', 'inventory.json'))).toBe(true)
  })

  it('is a no-op when QA_OBJECT_INVENTORY_SYNC=0', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created' },
      repoRoot, env: env({ QA_OBJECT_INVENTORY_SYNC: '0' }),
    })
    expect(res.recorded).toBe(false)
    expect(res.reason).toBe('disabled')
  })

  it('is a no-op for non-created status', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'partial' }, repoRoot, env: env(),
    })
    expect(res.recorded).toBe(false)
  })

  it('never throws — swallows errors into reason', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created' },
      repoRoot, env: env({ QA_BI_DEFAULT_URL: '' , QA_LIBRARY_DEFAULT_URL: '' }),
    })
    expect(res.recorded).toBe(false)
    expect(res.reason).toBe('no-env-url')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the hook module**

Create `skills/qa-browser-test/scripts/lib/inventorySyncHook.mjs`:

```javascript
// Best-effort Stage-5 hook: record a successfully-created object into the env inventory.
// NON-FATAL — never throws; a missing/disabled inventory never blocks a run.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { envIdFromUrl } from '../../../../lib/env-id.mjs'
import { recordVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { resultToInventoryObject } from '../../../strategy-object-inventory/scripts/lib/resultToInventory.mjs'

async function readManifestContext(runDir, objectName) {
  try {
    const raw = JSON.parse(await readFile(join(runDir, 'objects_to_create.json'), 'utf8'))
    const all = [...(raw.strategy_objects ?? []), ...(raw.standalone_files ?? [])]
    const entry = all.find((e) => e.name === objectName)
    return {
      objectType: entry?.object_type ?? 'other',
      folderPath: entry?.target_location ?? entry?.target_path ?? null,
    }
  } catch {
    return { objectType: 'other', folderPath: null }
  }
}

export async function maybeRecordToInventory({ runDir, unitId, result, repoRoot, env = process.env }) {
  try {
    if (env.QA_OBJECT_INVENTORY_SYNC === '0') return { recorded: false, reason: 'disabled' }
    if (!result || result.status !== 'created') return { recorded: false, reason: 'not-created' }
    const url = env.QA_BI_DEFAULT_URL || env.QA_LIBRARY_DEFAULT_URL
    if (!url) return { recorded: false, reason: 'no-env-url' }
    const envId = envIdFromUrl(url)
    const ctx = await readManifestContext(runDir, result.object_name ?? unitId)
    const obj = resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null,
      capturedAt: new Date().toISOString(),
    })
    if (!obj) return { recorded: false, reason: 'not-created' }
    await recordVerb({ repoRoot, envId, object: obj, scannedAt: obj.captured_at })
    return { recorded: true }
  } catch (err) {
    return { recorded: false, reason: err.message }
  }
}
```

- [ ] **Step 4: Run the hook test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs`
Expected: PASS — all four hook tests pass.

- [ ] **Step 5: Wire the hook into `atomicUnitCommit.mjs`**

In `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`:

1. Add to the import block at top:

```javascript
import { maybeRecordToInventory } from './inventorySyncHook.mjs'
```

2. Immediately AFTER the `appendObjectEndEvent` call for objects (line 145), inside the `if (kind === 'object')` branch, add the best-effort hook:

```javascript
  if (kind === 'object') {
    await appendObjectEndEvent(runDir, { stage: 'object_creation', attempt, object_name: unitId, status: result.status, timestamp: ts }, { locked: true })
    try {
      const sync = await maybeRecordToInventory({ runDir, unitId, result, repoRoot: resolveRepoRoot() })
      if (!sync.recorded && sync.reason && sync.reason !== 'disabled' && sync.reason !== 'not-created') {
        console.warn(`[inventory-sync] skipped for ${unitId}: ${sync.reason}`)
      }
    } catch (e) {
      console.warn(`[inventory-sync] threw for ${unitId}:`, e.message)
    }
  } else {
```

   (`resolveRepoRoot` is already imported/defined in this file — it is used at line 124. Reuse it; do not redefine.)

- [ ] **Step 6: Run the full atomicUnitCommit suite to confirm no regression**

```bash
npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs
```
Expected: PASS — existing commit tests still pass (hook is non-fatal and additive).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/inventorySyncHook.mjs skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs skills/qa-browser-test/scripts/test/inventorySyncHook.test.mjs
git commit -m "feat(qa-browser-test): best-effort Stage-5 inventory record hook (opt-out QA_OBJECT_INVENTORY_SYNC=0)"
```

---

## Task 15: strategy-test Topic-Map line

**Files:**
- Modify: `skills/strategy-test/SKILL.md` (Topic Map, "By UI mechanic" subsection, ~lines 75-149)

**Interfaces:**
- Adds ONE Topic-Map bullet pointing scenario subagents at the inventory `query` verb so an executor can resolve "an existing X" to a concrete object. No behavioral change to the knowledge skill. Format mirrors existing lines: `- [<path>](<path>) — <short description>`.
- The pointed-at line references the inventory CLI directly (the skill is invoked via its `run.sh query` verb); no new interaction-skills file is required for v1 — the bullet text carries the usage.
- Test: `tests/bash/strategy-test-topic-map-inventory.bats`

- [ ] **Step 1: Write the failing bash test**

Create `tests/bash/strategy-test-topic-map-inventory.bats`:

```bash
#!/usr/bin/env bats

@test "strategy-test Topic Map references strategy-object-inventory query" {
  run grep -q 'strategy-object-inventory' skills/strategy-test/SKILL.md
  [ "$status" -eq 0 ]
}
```

- [ ] **Step 2: Run the bash test to verify it fails**

Run: `bats tests/bash/strategy-test-topic-map-inventory.bats`
Expected: FAIL — no reference yet.

- [ ] **Step 3: Add the Topic-Map line**

In `skills/strategy-test/SKILL.md`, under the **By UI mechanic** subsection of the Topic Map, add:

```markdown
- strategy-object-inventory `query` — resolve "an existing <type>" to a concrete object: run `bash skills/strategy-object-inventory/scripts/run.sh query --env-id <env> --type <type> [--keywords <k>] [--feature <issue-key>]` and pick a match by name/folder_path before creating a fresh object.
```

- [ ] **Step 4: Run the bash test to verify it passes**

Run: `bats tests/bash/strategy-test-topic-map-inventory.bats`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/SKILL.md tests/bash/strategy-test-topic-map-inventory.bats
git commit -m "feat(strategy-test): Topic-Map line for strategy-object-inventory query"
```

---

## Task 16: Full-suite verification + plan close-out

**Files:** none (verification only).

- [ ] **Step 1: Run the full vitest suite**

Run: `npm run test:vitest`
Expected: PASS — all new + existing vitest tests green (env-id, scanParser, inventoryMerge, queryCore, resultToInventory, inventoryStore, verbs, scanAdapter, cli.smoke, inventorySeedBlock, objectsManifestEmitter.inventory, inventorySyncHook, plus untouched suites).

- [ ] **Step 2: Run the new bash tests**

Run: `bats tests/bash/qa-dep-classifier-inventory-rule.bats tests/bash/strategy-test-topic-map-inventory.bats`
Expected: PASS — 3 assertions across the two files pass. (The repo's `npm run test:bash` runs `bats tests/bash/*.bats`, so these are picked up by the full suite too.)

- [ ] **Step 3: Confirm the skill CLI runs from the bash entry (no browser)**

Run: `bash skills/strategy-object-inventory/scripts/run.sh --help`
Expected: prints the usage block (verbs `query`/`scan`/`record`/`sync-run`); exit 0.

- [ ] **Step 4: Telemetry epilogue (run last)**

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "strategy-object-inventory" "success" --source "skill-tool" 2>/dev/null || true
```

- [ ] **Step 5: Final commit (only if any test-config or doc tweak was needed)**

```bash
git status --porcelain   # expect clean if Tasks 1-15 each committed their own work
# If anything is uncommitted from verification fixes:
# git add -A && git commit -m "chore(inventory): verification fixups"
```

---

## Self-Review

**Spec coverage** (each acceptance criterion → task):
1. New skill skeleton (SKILL.md + scripts/lib/test, pure lib, telemetry, TDD) → Tasks 2-10.
2. CLI verbs scan/query/record/sync-run with flags → Tasks 7, 9 (+ SKILL.md docs Task 10).
3. Store at `environments/<env-id>/inventory.json`, merge key, never-clobber-created, add/update only → Tasks 3, 6.
4. Shared `lib/env-id.mjs` → Task 1.
5. Consumer integrations: orchestrator Phase 7 seed + dep-classifier rule (Tasks 11-13); qa-browser-test Stage 5 record hook opt-out + non-fatal (Task 14); Stage 2 seed / Stage 3 advisory flow in via the SAME `objects_to_create.json` seed mechanism the orchestrator already feeds (covered by Task 12 producing inventory-seeded entries that flow through the existing `seedNormalizer`/`buildDepClassifierPrompt` Stage 2 path — see Judgment Calls); strategy-test Topic-Map line (Task 15).
6. Tests: pure unit (Tasks 1-5), I/O boundary on temp dirs (Tasks 6, 7, 14), subprocess smoke honoring `BROWSER_CAPTURE_UNAVAILABLE` (Task 9), consumer seed-block + dep-classifier rule tests (Tasks 11, 13) → all present.

**Placeholder scan:** no TBD/TODO; every code step shows complete code; every command has expected output.

**Type consistency:** `InventoryObject` shape is identical across scanParser (Task 2), inventoryMerge (Task 3), resultToInventory (Task 5), and store fixtures (Task 6). `mergeKey`/`mergeObjects`/`queryCore`/`resultToInventoryObject`/`recordVerb`/`queryVerb`/`syncRunVerb`/`buildInventorySeedBlock`/`maybeRecordToInventory`/`envIdFromUrl` names are used consistently in every consuming task. `buildDepClassifierPrompt` gains an optional field without breaking existing callers.

## Judgment Calls (seam reality vs design assumptions)

1. **Stage 2 / Stage 3 are covered transitively, not by new edits.** The design (§"Consumer integration 2") says the inventory seed block "flows in" to Stage 2's existing `## Seed` audit-and-enrich and Stage 3 planner. The real Stage 2 path (`skills/qa-browser-test/scripts/lib/runStage.mjs` `buildStage2SeedAwarePrompt`, `seedNormalizer.mjs`) reads a seed file and dispatches `qa-dep-classifier` — the SAME agent the orchestrator's Phase 7 seeds. So the inventory entries are introduced once (Task 12, orchestrator side) and the `source:"inventory"` rule (Task 13) governs the agent in BOTH callers. Stage 3 (`testPlanBuilder.mjs` `formatObjectsContext`) already renders `objects_to_create.json` into the planner prompt, so inventory-reused entries become advisory context automatically. No qa-browser-test Stage 2/3 code change is needed for v1; adding one would duplicate the seed mechanism. This is the DRY reading of the design and is called out here explicitly.

2. **`folder_path` source for created objects.** The created-object `result.json` (confirmed at `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs`) does NOT carry a folder path — only `object_name`/`status`/`location`. The design's `folder_path` for created rows is therefore joined from the run's `objects_to_create.json` entry (`target_location`/`target_path`), implemented in `syncRunVerb` (Task 7) and the Stage 5 hook (Task 14). When no matching manifest entry exists, `folder_path` is `null` — honest to the schema's "best-effort" note.

3. **`BROWSER_CAPTURE_UNAVAILABLE` is gated by an explicit env var (`STRATEGY_OBJECT_INVENTORY_BROWSER=1`)** rather than a live `which playwright-cli` probe. The design only requires the guard + clean exit be concrete and subprocess-testable; an explicit gate makes the smoke test deterministic in CI and lets a real run opt in. The adapter docstring notes a deployment can extend the gate to probe the binary.

4. **Telemetry epilogue is documented in SKILL.md and invoked by the caller**, matching the existing convention in `skills/qa-plan-gap-miner/SKILL.md` (the epilogue is NOT embedded in skill code).

5. **`qa-dep-classifier` is currently NOT mirrored to `.github/agents/`.** Verified: `.claude/agents/qa-dep-classifier.agent.md` exists; `.github/agents/qa-dep-classifier.agent.md` does NOT (though `.github/agents/` already mirrors ~10 other agents like `qa-object-creator`, `qa-scenario-executor`). The design and CLAUDE.md's "Spawn Subagent Pattern" both call for the copilot mirror, so Task 13 EDITS the authoritative `.claude/` file and CREATES the `.github/` mirror (via `cp`) to restore parity. This is a deliberate fix, not an invented file — flagged here because the design assumed both files already existed.

6. **The audit-and-enrich list in the agent currently ends at item `5. Output only valid JSON.` (`.claude/agents/qa-dep-classifier.agent.md:91`).** Task 13 inserts the inventory rule as item `5` and renumbers the old `5` to `6`, keeping the list sequential and the "output only valid JSON" instruction last (where the agent expects it).
