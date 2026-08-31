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
  it('preserves aggregate and limited queries exactly', async () => {
    const v1 = JSON.parse(readFileSync(ARCHIVE_V1_PATH, 'utf8'))
    const v2 = await readInventory(REPO_ROOT, ENV_ID, emptyInventory({ id: ENV_ID }))
    // Post-migration changes are pinned explicitly: 8 new users plus one pre-existing dashboard
    // tagged for BCIN-8194. Projecting that dashboard back to its archived row, stripping the
    // users, and dropping v2 rows with no v1 identity must re-produce v1 byte-for-byte.
    const added = v2.objects.filter((o) => o.object_type === 'user' && (o.feature_tags ?? []).includes('BCIN-8194'))
    const pilotDashboard = v2.objects.find((o) => o.object_type === 'dashboard' && o.name === 'Sales data Dashboard')
    const archivedDashboard = v1.objects.find((o) => o.object_type === 'dashboard' && o.name === 'Sales data Dashboard')
    expect(added).toHaveLength(8)
    expect(pilotDashboard.feature_tags).toContain('BCIN-8194')
    const normalized = v2.objects
      .filter((o) => !added.includes(o) && v1.objects.some((row) => sameIdentity(o, row)))
      .map((o) => o === pilotDashboard ? archivedDashboard : o)
    expect({ ...v2, last_scanned_at: v1.last_scanned_at, objects: normalized }).toEqual(v1)
    for (const feature of ['BCIN-8324', 'BCIN-8337', 'BCED-4945']) {
      expect(queryCore(v2, { feature, limit: 30 })).toEqual(queryCore(v1, { feature, limit: 30 }))
    }
  })

  // rebuild validates shard objects more strictly than the shared read path does. Real data must
  // clear that stricter bar, and a rebuild of an already-valid store must be a byte-identical
  // rewrite — so this runs against a COPY, never the committed store itself.
  it('rebuilds the committed store to byte-identical files', async () => {
    const { root, envDir } = tempEnvironment()
    const committed = join(REPO_ROOT, 'environments', ENV_ID, 'inventory')
    cpSync(committed, join(envDir, 'inventory'), { recursive: true })

    const result = await rebuildInventory(root, ENV_ID)

    expect(result).toMatchObject({ rebuilt: true, totalObjects: 273, metadataRecovered: true, quarantined: [] })
    for (const file of ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']) {
      expect(readFileSync(join(envDir, 'inventory', file), 'utf8')).toBe(readFileSync(join(committed, file), 'utf8'))
    }
  })
})
