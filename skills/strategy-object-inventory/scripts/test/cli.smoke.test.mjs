import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { scanVerb } from '../cli.mjs'
import { recordVerb, queryVerb } from '../lib/verbs.mjs'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')
const AT = '2026-06-22T00:00:00Z'

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-cli-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: SCRIPTS_DIR, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, STRATEGY_OBJECT_INVENTORY_BROWSER: '0', QA_SKILLS_REPO_ROOT: repoRoot, ...env },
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

  it('lists rebuild in the usage text', () => {
    const r = run(['frobnicate'])
    expect(`${r.stderr}`).toContain('rebuild')
  })
})

describe('cli.mjs rebuild (subprocess smoke)', () => {
  it('repairs a store bricked by a stray file and reports the quarantine', async () => {
    await recordVerb({
      repoRoot,
      envId: 'e1',
      object: {
        name: 'RPT_Seed', object_type: 'report', object_id: null, folder_path: 'Shared Reports/BCED-4819',
        owner: 'mstr1', project: 'Tutorial', capabilities: [], open_url: null, source: 'created',
        created_by_run: null, feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: false,
      },
      scannedAt: AT,
    })
    writeFileSync(join(repoRoot, 'environments', 'e1', 'inventory', 'report.json.orig'), '<<<<<<< HEAD\n')

    const r = run(['rebuild', '--env-id', 'e1'])

    expect(r.status).toBe(0)
    expect(`${r.stdout}`).toContain('rebuilt metadata for env e1')
    expect(`${r.stdout}`).toContain('report.json.orig')
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out.map((o) => o.name)).toEqual(['RPT_Seed'])
  })

  it('exits 1 when there is nothing to rebuild', () => {
    const r = run(['rebuild', '--env-id', 'nope'])
    expect(r.status).toBe(1)
    expect(`${r.stderr}`).toContain('INVENTORY_SHARD_MISSING')
  })
})

describe('scanVerb lock scope', () => {
  // The browser capture is long and must run OUTSIDE the inventory lock, so a `record`
  // issued while it is in flight has to survive. A scan that saved its pre-scan snapshot
  // would silently drop that record.
  it('preserves a record written during the browser capture window', async () => {
    const capture = async () => {
      await recordVerb({
        repoRoot,
        envId: 'e1',
        object: {
          name: 'DSH_Recorded-During-Capture', object_type: 'dashboard', object_id: 'G9',
          folder_path: 'Shared Reports/BCED-4819', owner: 'mstr1', project: 'P',
          capabilities: [], open_url: null, source: 'created', created_by_run: 'run-9',
          feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: true,
        },
        scannedAt: AT,
      })
      return [{ name: 'Scanned-Row', type: 'report', owner: 'mstr1', folder_path: 'Shared Reports/BCED-4819' }]
    }

    const res = await scanVerb({
      repoRoot, envId: 'e1', roots: ['Shared Reports'], deep: false, scannedAt: AT, capture,
    })
    expect(res.scanned).toBe(1)

    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out.map((o) => o.name).sort()).toEqual(['DSH_Recorded-During-Capture', 'Scanned-Row'])
  })

  // scanParser.mjs passes a raw row's `name` through unguarded, so a malformed capture row
  // reaches the same merge boundary as record/scan. It must fail the same way there.
  it('rejects a scanned row with no name, leaving the store unchanged', async () => {
    const capture = async () => [{ type: 'report', owner: 'mstr1', folder_path: 'Shared Reports/BCED-4819' }]
    await expect(scanVerb({
      repoRoot, envId: 'e1', roots: ['Shared Reports'], deep: false, scannedAt: AT, capture,
    })).rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toEqual([])
  })

  it('reads scan roots and project from the stored inventory when no --root is given', async () => {
    await recordVerb({
      repoRoot,
      envId: 'e1',
      object: {
        name: 'RPT_Seed', object_type: 'report', object_id: null, folder_path: 'Shared Reports/BCED-4819',
        owner: 'mstr1', project: 'Tutorial', capabilities: [], open_url: null, source: 'created',
        created_by_run: null, feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: false,
      },
      scannedAt: AT,
    })

    const seen = []
    const capture = async (args) => {
      seen.push(args)
      return [{ name: 'From-Scan', type: 'report', owner: 'mstr1', folder_path: 'Shared Reports/BCED-4819' }]
    }
    await scanVerb({ repoRoot, envId: 'e1', roots: [], deep: true, scannedAt: AT, capture })

    expect(seen).toEqual([{ scanRoots: [], deep: true }])
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out.map((o) => o.name).sort()).toEqual(['From-Scan', 'RPT_Seed'])
  })
})

describe('cli.mjs query --on-grid (subprocess smoke)', () => {
  it('returns only objects with that unit kind on the grid', async () => {
    const grid = { rows: [{ name: 'Age Groups', kind: 'custom-group' }] }
    await recordVerb({ repoRoot, envId: 'e1', object: { name: 'RPT_A', object_type: 'report', folder_path: 'Shared Reports/X', source: 'created', grid }, scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: { name: 'RPT_B', object_type: 'report', folder_path: 'Shared Reports/X', source: 'created' }, scannedAt: AT })
    const r = run(['query', '--env-id', 'e1', '--on-grid', 'custom-group'])
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout).map((o) => o.name)).toEqual(['RPT_A'])
  })
})

describe('cli.mjs record-content (subprocess smoke)', () => {
  it('creates a row from a saved definition file and prints the outcome', async () => {
    const file = join(repoRoot, 'def.json')
    writeFileSync(file, JSON.stringify({ id: 'R7', definition: { grid: { rows: [{ name: 'Category', type: 'attribute' }], columns: [], pageBy: [] } } }))
    const r = run(['record-content', '--env-id', 'e1', '--definition', file, '--name', 'RPT_Seven', '--folder', 'Shared Reports/BCFR-6864'])
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout)).toEqual({ name: 'RPT_Seven', created: true })
    const [row] = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(row.grid.rows).toEqual([{ name: 'Category', kind: 'attribute' }])
  })

  it('exits 1 naming the contract for an unprefixed new report', () => {
    const file = join(repoRoot, 'def.json')
    writeFileSync(file, JSON.stringify({ id: 'R8', definition: { grid: { rows: [] } } }))
    const r = run(['record-content', '--env-id', 'e1', '--definition', file, '--name', 'Seven', '--folder', 'Shared Reports/X'])
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('must start with RPT_')
  })
})
