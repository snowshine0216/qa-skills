// Real end-to-end guard: the committed v2 shard store for tec-l-1183620 must preserve the
// v1 monolithic inventory (retained audit-only under `archive/`) byte-exactly, modulo
// objects legitimately recorded after the migration (the 8 BCIN-8194 users, one existing
// dashboard explicitly tagged for the inventory-reuse acceptance pilot, and later-recorded
// objects with no archived v1 identity).
// This never mocks the store — it reads both real committed files directly, and takes v1
// from its explicit archive path because no runtime code path resolves v1 any more.
import { afterAll, describe, it, expect } from 'vitest'
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readInventory, rebuildInventory } from '../lib/inventoryRepository.mjs'
import { emptyInventory } from '../lib/inventoryStore.mjs'
import { queryCore } from '../lib/queryCore.mjs'
import { PRUNE_NAMES } from '../lib/inventoryCurateSpec.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
const ENV_ID = 'tec-l-1183620'
const ARCHIVE_FILE = 'inventory-v1-monolithic-2026-07-20.json'
const ARCHIVE_V1_PATH = join(REPO_ROOT, 'environments', ENV_ID, 'archive', ARCHIVE_FILE)

const V1_FIXTURE = Object.freeze({
  env: { id: ENV_ID },
  scan_roots: ['Shared Reports'],
  last_scanned_at: '2026-07-20T00:00:00Z',
  objects: [{ name: 'Legacy monolithic row', object_type: 'report' }],
})

const tempRoots = []

const hasObjectId = (object) => Boolean(object.object_id)

const sameIdentity = (left, right) =>
  hasObjectId(left) && hasObjectId(right)
    ? left.object_id === right.object_id
    : left.object_type === right.object_type && left.name === right.name

const mentions8337 = (value) => /bcin-8337/i.test(String(value ?? ''))

const is8337Repaired = (object) =>
  mentions8337(object.folder_path) || (object.feature_tags ?? []).some(mentions8337)

const isPilotDashboard = (object) => object.object_type === 'dashboard' && object.name === 'Sales data Dashboard'

const tempEnvironment = () => {
  const root = mkdtempSync(join(tmpdir(), 'inventory-archive-isolation-'))
  tempRoots.push(root)
  const envDir = join(root, 'environments', ENV_ID)
  mkdirSync(envDir, { recursive: true })
  return { root, envDir }
}

afterAll(() => tempRoots.forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('archive isolation', () => {
  it('ignores an archived v1 file and returns the seed', async () => {
    const { root, envDir } = tempEnvironment()
    mkdirSync(join(envDir, 'archive'))
    writeFileSync(join(envDir, 'archive', ARCHIVE_FILE), `${JSON.stringify(V1_FIXTURE, null, 2)}\n`, 'utf8')
    const seed = emptyInventory({ id: ENV_ID })
    expect(await readInventory(root, ENV_ID, seed)).toEqual(seed)
  })

  it('ignores a root v1 inventory.json and returns the seed', async () => {
    const { root, envDir } = tempEnvironment()
    writeFileSync(join(envDir, 'inventory.json'), `${JSON.stringify(V1_FIXTURE, null, 2)}\n`, 'utf8')
    const seed = emptyInventory({ id: ENV_ID })
    expect(await readInventory(root, ENV_ID, seed)).toEqual(seed)
  })
})

describe('real inventory regression (tec-l-1183620)', () => {
  it('keeps leftover v1 identities, drops prune names, and pins 8337/9446/8324 queries', async () => {
    const v1 = JSON.parse(readFileSync(ARCHIVE_V1_PATH, 'utf8'))
    const v2 = await readInventory(REPO_ROOT, ENV_ID, emptyInventory({ id: ENV_ID }))
    const added = v2.objects.filter((o) => o.object_type === 'user' && (o.feature_tags ?? []).includes('BCIN-8194'))
    const pilotDashboard = v2.objects.find(isPilotDashboard)
    expect(added).toHaveLength(8)
    expect(pilotDashboard.feature_tags).toContain('BCIN-8194')

    for (const row of v2.objects) {
      if (is8337Repaired(row) || isPilotDashboard(row)) continue
      const archived = v1.objects.find((candidate) => sameIdentity(row, candidate))
      if (!archived) continue
      expect(row.name).toBe(archived.name)
      expect(row.object_id).toBe(archived.object_id)
    }

    const prunedReports = v2.objects.filter((o) => o.object_type === 'report' && PRUNE_NAMES.has(o.name))
    expect(prunedReports).toEqual([])

    expect(queryCore(v2, { feature: 'BCED-4945', limit: 30 })).toEqual(queryCore(v1, { feature: 'BCED-4945', limit: 30 }))

    const names8337 = queryCore(v2, { feature: 'BCIN-8337', limit: 30 }).map((o) => o.name)
    expect(names8337).toEqual(expect.arrayContaining([
      'RPT_RankShortcutGrid', 'RPT_FlatStructure', 'RPT_BCIN8337_SubtotaledStructure',
    ]))
    expect(names8337).not.toContain('Rank-shortcut grid')
    expect(names8337).not.toContain('Quick-sort-ready grid')

    const tagged9446 = queryCore(v2, { feature: 'BCIN-9446', limit: 30 })
    expect(tagged9446).toHaveLength(26)
    expect(tagged9446.find((o) => o.name === 'RPT_NormalObjectPrompt')?.object_id).toBe('0C8EF0EE9F4988A505BC08B2A2E1D2DD')
    expect(tagged9446.find((o) => o.name === 'DSH_DossierShortcut')?.object_id).toBe('855CDC15634ABCA9D68801AAE39F0F6E')

    const levelPrompt = queryCore(v2, { feature: 'BCIN-8324', keywords: 'RPT_LevelPrompt' })
    expect(levelPrompt.some((o) => o.object_id === '9D156B05EC42F55B12C9639355358883')).toBe(true)
  })

  // rebuild validates shard objects more strictly than the shared read path does. Real data must
  // clear that stricter bar, and a rebuild of an already-valid store must be a byte-identical
  // rewrite — so this runs against a COPY, never the committed store itself.
  it('rebuilds the committed store to byte-identical files', async () => {
    const { root, envDir } = tempEnvironment()
    const committed = join(REPO_ROOT, 'environments', ENV_ID, 'inventory')
    cpSync(committed, join(envDir, 'inventory'), { recursive: true })

    const result = await rebuildInventory(root, ENV_ID)

    expect(result).toMatchObject({ rebuilt: true, totalObjects: 263, metadataRecovered: true, quarantined: [] })
    for (const file of ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']) {
      expect(readFileSync(join(envDir, 'inventory', file), 'utf8')).toBe(readFileSync(join(committed, file), 'utf8'))
    }
  })
})
