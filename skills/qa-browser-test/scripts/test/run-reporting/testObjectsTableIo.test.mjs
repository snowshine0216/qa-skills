// S5.2 I/O boundary for the Test objects table: test_objects_manifest.json + the env
// inventory (readInventory under QA_STRATEGY_TEST_REPO_ROOT) are read here and NOWHERE
// else; every inventory failure degrades to `inventory_lookup: 'unavailable'` and never
// throws, while the repro path's objects read stays fail-closed (readReportContext).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initializeInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import {
  loadTestObjectsTable, readReportContext, envSummary, readJsonSafe,
} from '../../lib/run-reporting/testObjectsTableIo.mjs'
import { makeRunDirFixture } from '../helpers/reproFixture.mjs'

const ENV_ID = 'library.example.test'
const OID = 'AAAA0000000000000000000000000001'
const OPEN_URL = `https://library.example.test/MicroStrategyLibrary/app/PROJ1234/${OID}`
const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'One' }],
  execution_units: [{ id: 'u-1', source_scenario_id: 'scenario-01' }, { id: 'u-2', source_scenario_id: 'scenario-01' }],
  checks: [{ check_id: 'c1', unit_id: 'u-1', fixture_name: 'RPT_A' }, { check_id: 'c2', unit_id: 'u-2', fixture_name: 'RPT_A' }],
}
const ROW_A = {
  alias: 'RPT_A', kind: 'strategy_object', object_type: 'report', decision: 'reuse_inventory',
  current: { status: 'created', object_id: OID, folder_path: 'Shared Reports/T', source: 'inventory', reused_from_inventory: true, creation_route: null },
  target: { name: 'RPT_A', folder_path: 'Shared Reports/T' }, candidates: [],
}

const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value), 'utf8')

async function seedInventory(repoRoot, objects) {
  await initializeInventory(repoRoot, ENV_ID, { env: { id: ENV_ID }, scan_roots: [], last_scanned_at: null, objects })
}

function makeRunDir(base, { manifest = MANIFEST, rows = [ROW_A], envId = ENV_ID } = {}) {
  const runDir = join(base, 'run')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  if (manifest) writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  if (rows) writeJson(join(runDir, 'test_objects_manifest.json'), { schema_version: 1, rows })
  if (envId) writeJson(join(runDir, 'context', 'inventory_reuse_manifest.json'), { status: 'valid', env_id: envId })
  return runDir
}

describe('loadTestObjectsTable (I/O)', () => {
  let base
  let previousRepoRoot
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'tot-io-'))
    previousRepoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    process.env.QA_STRATEGY_TEST_REPO_ROOT = join(base, 'repo')
    mkdirSync(join(base, 'repo'), { recursive: true })
  })
  afterEach(() => {
    if (previousRepoRoot === undefined) delete process.env.QA_STRATEGY_TEST_REPO_ROOT
    else process.env.QA_STRATEGY_TEST_REPO_ROOT = previousRepoRoot
    rmSync(base, { recursive: true, force: true })
  })

  it('loadTestObjectsTable reads test_objects_manifest.json and the env inventory, accepts a null objects aggregate, and degrades inventory_lookup to unavailable without throwing', async () => {
    await seedInventory(join(base, 'repo'), [{ name: 'RPT_A', object_type: 'report', object_id: OID, folder_path: 'Shared Reports/T', open_url: OPEN_URL }])
    const runDir = makeRunDir(base)

    const ok = await loadTestObjectsTable({ runDir, coverageManifest: MANIFEST, unitIds: ['u-1'], objects: null })
    expect(ok.inventory_lookup).toBe('ok')
    expect(ok.rows).toHaveLength(1)
    expect(ok.rows[0]).toMatchObject({ unit_id: 'u-1', alias: 'RPT_A', resolved: true, identity_source: 'manifest_current', object_id: OID, folder_path: '/Shared Reports/T', open_url: OPEN_URL, source: 'inventory' })
    expect(ok.unresolved_aliases).toEqual([])
    expect(ok.markdown.startsWith('## Test objects\n\n| Scenario | Alias | Role | Title | Object id | Folder | Open |')).toBe(true)
    expect(ok.markdown).toContain(`[open](${OPEN_URL})`)

    // No env_id → no inventory read, table still resolves, open_url null.
    const noEnv = await loadTestObjectsTable({ runDir: makeRunDir(join(base, 'b'), { envId: null }), coverageManifest: MANIFEST, unitIds: ['u-1'], objects: null })
    expect(noEnv.inventory_lookup).toBe('unavailable')
    expect(noEnv.rows[0]).toMatchObject({ object_id: OID, open_url: null })

    // Corrupt inventory directory → readInventory throws → degraded, never propagated.
    const corruptRoot = join(base, 'corrupt-repo')
    mkdirSync(join(corruptRoot, 'environments', ENV_ID, 'inventory'), { recursive: true })
    writeFileSync(join(corruptRoot, 'environments', ENV_ID, 'inventory', 'metadata.json'), '{not json', 'utf8')
    process.env.QA_STRATEGY_TEST_REPO_ROOT = corruptRoot
    const corrupt = await loadTestObjectsTable({ runDir, coverageManifest: MANIFEST, unitIds: ['u-1'], objects: null })
    expect(corrupt.inventory_lookup).toBe('unavailable')
    expect(corrupt.rows[0]).toMatchObject({ object_id: OID, open_url: null })
  })

  it('returns the skipped shape for a run with no coverage manifest and reads no inventory when no alias is bound', async () => {
    expect(await loadTestObjectsTable({ runDir: makeRunDir(base), coverageManifest: null, unitIds: ['u-1'], objects: null }))
      .toEqual({ rows: [], unresolved_aliases: [], markdown: '', inventory_lookup: 'skipped' })
    const unbound = { ...MANIFEST, checks: [] }
    const out = await loadTestObjectsTable({ runDir: makeRunDir(join(base, 'c'), { manifest: unbound, rows: [] }), coverageManifest: unbound, unitIds: null, objects: null })
    expect(out).toEqual({ rows: [], unresolved_aliases: [], markdown: '', inventory_lookup: 'skipped' })
  })

  it('resolves from a caller-supplied aggregate when test_objects_manifest.json is absent', async () => {
    const runDir = makeRunDir(base, { rows: null, envId: null })
    const objects = { strategy_objects: [{ name: 'RPT_A', object_type: 'report', object_id: OID, folder_path: 'Shared Reports/T', status: 'created', reused_from_inventory: true }], standalone_files: [] }
    const out = await loadTestObjectsTable({ runDir, coverageManifest: MANIFEST, unitIds: null, objects })
    expect(out.rows.map((r) => r.unit_id)).toEqual(['u-1', 'u-2'])
    expect(out.rows[0]).toMatchObject({ identity_source: 'object_result', source: 'inventory', object_id: OID, decision: null })
  })
})

describe('readReportContext / envSummary / readJsonSafe', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'report-ctx-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('returns the fail-closed objects aggregate, the env summary and the test-objects table for a run dir', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    const coverageManifest = {
      coverage_contract_version: 2,
      execution_units: [{ id: 'scenario-11', source_scenario_id: 'scenario-11' }],
      checks: [{ check_id: 'c1', unit_id: 'scenario-11', fixture_name: 'RPT_IntelligentCube' }],
    }
    const ctx = await readReportContext({ runDir, coverageManifest, unitIds: ['scenario-11'] })
    expect(ctx.objects.strategy_objects[0].name).toBe('RPT_IntelligentCube')
    expect(ctx.env).toEqual({ url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary', user: 'mstr1' })
    // The legacy fixture entry carries `created: true` but no `status`; the boolean is treated
    // as status 'created' (objectPendingSelection.mjs back-compat convention).
    expect(ctx.testObjects.rows[0]).toMatchObject({ unit_id: 'scenario-11', alias: 'RPT_IntelligentCube', object_id: '906D1E304A42A1F05BAE2A93BB4907DE', identity_source: 'object_result', resolved: true, source: 'created' })
    expect(ctx.testObjects.inventory_lookup).toBe('unavailable')
  })

  it('defaults objects to an empty aggregate when the objects store is missing, and env to empty strings', async () => {
    const runDir = join(dir, 'bare')
    mkdirSync(runDir, { recursive: true })
    const ctx = await readReportContext({ runDir, coverageManifest: null, unitIds: [] })
    expect(ctx.objects).toEqual({ strategy_objects: [], standalone_files: [] })
    expect(ctx.env).toEqual({ url: '', user: '' })
    expect(ctx.testObjects.inventory_lookup).toBe('skipped')
  })

  it('envSummary keeps url + first user only; readJsonSafe returns the fallback on parse failure', async () => {
    expect(envSummary({ envs: { library: { urls: { default: 'https://h/L' }, users: { admin: { user: 'a', pass_env: 'X' }, other: { user: 'b' } } } } })).toEqual({ url: 'https://h/L', user: 'a' })
    expect(envSummary({})).toEqual({ url: '', user: '' })
    expect(envSummary(null)).toEqual({ url: '', user: '' })
    const bad = join(dir, 'bad.json')
    writeFileSync(bad, '{nope', 'utf8')
    expect(await readJsonSafe(bad, { fallback: true })).toEqual({ fallback: true })
    expect(await readJsonSafe(join(dir, 'missing.json'), null)).toBeNull()
  })
})
