// S5.2 (qbt-test-objects-row/v1): both reports carry a Test objects table resolved from
// MANIFEST BINDINGS (coverage_execution_manifest.checks[].fixture_name per unit), not from
// `**Uses:**` tokens — the v2 scaffold never writes a Uses block, so every 9446 dossier
// carried `uses: []` (plan F5). Identity joins object_result → manifest_current → first
// reuse-eligible candidate; open_url comes only from the env inventory (or oid
// substitution for a clone of a base with a URL) — never invented.
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { buildTestObjectManifest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import {
  buildTestObjectsTable, renderTestObjectsTableMd, resolveUnitUses, rowsForUnit,
  resolveOpenUrl, normalizeFolderPath, preserveOpenUrls,
} from '../../lib/run-reporting/testObjectsTable.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const UNIT_36 = 'scenario-36--Library-Report--authoring'
const UNIT_40 = 'scenario-40--Library-Report--authoring'
const BASE_OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const CLONE_OID = '00000000000000000000000000000036'
const BASE_URL = `https://library.example.test/MicroStrategyLibrary/app/PROJ1234/${BASE_OID}`
const CLONE_URL = `https://library.example.test/MicroStrategyLibrary/app/PROJ1234/${CLONE_OID}`
const TABLE_HEADER = '## Test objects\n\n| Scenario | Alias | Role | Title | Object id | Folder | Open |'

const isSelectedScenario = (sourceId) => {
  const n = Number(String(sourceId).match(/^scenario-(\d+)$/)?.[1])
  return n >= 34 && n <= 53
}

const cloneRow = (alias, scenarioId, over = {}) => ({
  alias, kind: 'clone', source: 'clone', clone_of: 'RPT_NormalObjectPrompt',
  clone_owner: { scenario_id: scenarioId, surface: 'Library-Report' },
  object_type: 'report', decision: 'clone_from_inventory', scope: 'selected',
  current: { status: 'created', object_id: CLONE_OID, folder_path: 'Shared Reports/BCIN-9446', source: 'clone', reused_from_inventory: false, creation_route: null },
  target: { name: alias, folder_path: 'Shared Reports/BCIN-9446' },
  candidates: [], bound_units: [{ source_scenario_id: scenarioId, binding_kind: 'iteration' }],
  ...over,
})
const CLONE_ROW = cloneRow('RPT_NormalObjectPrompt__x36', 'scenario-36')
const DEFERRED_ROW = cloneRow('RPT_NormalObjectPrompt__x40', 'scenario-40', {
  scope: 'deferred',
  current: { status: 'out_of_scope', object_id: null, folder_path: 'Shared Reports/BCIN-9446', source: 'clone', reused_from_inventory: false, creation_route: null },
})

// Mirrors S2's exclusive-clone check rewrite for two units without importing applyExclusiveClones.
const rewriteChecks = (manifest, byUnit) => ({
  ...manifest,
  checks: manifest.checks.map((c) => (byUnit[c.unit_id] ? { ...c, fixture_name: byUnit[c.unit_id] } : c)),
})

function fixtureInputs() {
  const scenarios = readFixture('scenarios.json')
  const aggregate = readFixture('objects_aggregate.json')
  const inventoryManifest = readFixture('inventory_reuse_manifest.json')
  const frozen = buildManifest({ parsedPlan: { scenarios }, objectsToCreate: aggregate })
  const manifest = rewriteChecks(frozen, { [UNIT_36]: CLONE_ROW.alias, [UNIT_40]: DEFERRED_ROW.alias })
  const unitIds = manifest.execution_units.filter((u) => isSelectedScenario(u.source_scenario_id)).map((u) => u.id)
  const built = buildTestObjectManifest({ aggregate, inventoryManifest, scenarios, runId: 'BCIN-S5', generatedAt: '2026-09-17T00:00:00.000Z' })
  const testObjectsManifest = { rows: [...built.rows, CLONE_ROW, DEFERRED_ROW] }
  const inventoryRows = [{ object_id: BASE_OID, open_url: BASE_URL }]
  return { manifest, aggregate, testObjectsManifest, inventoryRows, unitIds }
}

function writeEvidence(markdown, uses) {
  const dir = process.env.QBT_S5_EVIDENCE_DIR
  if (!dir) return
  const target = resolve(process.cwd(), dir)
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'test-objects-table.md'), markdown)
  writeFileSync(join(target, 'reverification_uses.json'), `${JSON.stringify(uses, null, 2)}\n`)
}

describe('buildTestObjectsTable — bcin9446 fixture (35 selected units)', () => {
  it('resolves inventory-reused, cloned and deferred aliases from manifest bindings to alias, role, title, oid, normalized folder and open URL with uses empty in test_progress', () => {
    const { manifest, aggregate, testObjectsManifest, inventoryRows, unitIds } = fixtureInputs()
    expect(unitIds).toHaveLength(35)

    const { rows, unresolved_aliases } = buildTestObjectsTable({ coverageManifest: manifest, testObjectsManifest, objects: aggregate, inventoryRows, unitIds })

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => unitIds.includes(r.unit_id))).toBe(true)
    expect(rows.some((r) => r.unit_id === 'scenario-01--Library-Report--consumption')).toBe(false)
    expect(unresolved_aliases).toEqual([])

    const template = rows.find((r) => r.alias === 'RPT_TemplatePrompt')
    const templateEntry = aggregate.strategy_objects.find((e) => e.name === 'RPT_TemplatePrompt')
    expect(templateEntry.object_id.startsWith('21FCCB81')).toBe(true)
    expect(template).toMatchObject({
      resolved: true, identity_source: 'object_result', source: 'inventory', object_id: templateEntry.object_id,
      folder_path: '/Shared Reports/BCIN-9446', title: 'RPT_TemplatePrompt', role: 'base', open_url: null,
    })

    const bases = rows.filter((r) => r.alias === 'RPT_NormalObjectPrompt')
    expect(bases.length).toBeGreaterThan(0)
    expect(bases.every((r) => r.open_url === BASE_URL)).toBe(true)

    const clone = rowsForUnit(rows, UNIT_36)
    expect(clone).toHaveLength(1)
    expect(clone[0]).toMatchObject({
      alias: CLONE_ROW.alias, role: 'clone of RPT_NormalObjectPrompt', source: 'clone', identity_source: 'manifest_current',
      object_id: CLONE_OID, folder_path: '/Shared Reports/BCIN-9446', open_url: CLONE_URL, source_scenario_id: 'scenario-36',
    })

    const deferred = rowsForUnit(rows, UNIT_40)
    expect(deferred).toHaveLength(1)
    expect(deferred[0]).toMatchObject({ source: 'deferred', status: 'deferred', resolved: false, object_id: null })
    expect(unresolved_aliases).not.toContain(DEFERRED_ROW.alias)

    const uses = resolveUnitUses({ unitId: UNIT_36, usesTokens: [], objects: aggregate, rows })
    expect(uses).toHaveLength(1)
    expect(uses[0]).toMatchObject({
      name: CLONE_ROW.alias, resolved: true, object_id: CLONE_OID, target_location: '/Shared Reports/BCIN-9446',
      alias: CLONE_ROW.alias, role: 'clone of RPT_NormalObjectPrompt', open_url: CLONE_URL, source: 'clone', identity_source: 'manifest_current',
    })
    expect(Array.isArray(uses[0].components)).toBe(true)

    const markdown = renderTestObjectsTableMd(rows)
    expect(markdown.startsWith(TABLE_HEADER)).toBe(true)
    expect(markdown).toContain('| clone of RPT_NormalObjectPrompt (clone) |')
    expect(markdown).toContain('| clone of RPT_NormalObjectPrompt (deferred) |')
    expect(markdown).toContain(`[open](${CLONE_URL})`)
    expect(markdown).not.toContain('tec-l-')
    expect(markdown).not.toMatch(/pass(word)?[=:]/i)
    writeEvidence(markdown, uses)
  })

  it('orders rows by unit id (natural) then alias, and legacy Uses tokens are appended only when not already bound', () => {
    const { manifest, aggregate, testObjectsManifest, inventoryRows, unitIds } = fixtureInputs()
    const { rows } = buildTestObjectsTable({ coverageManifest: manifest, testObjectsManifest, objects: aggregate, inventoryRows, unitIds })
    const unitOrder = [...new Set(rows.map((r) => r.unit_id))]
    expect(unitOrder[0].startsWith('scenario-34--')).toBe(true)
    expect(unitOrder[unitOrder.length - 1].startsWith('scenario-53--')).toBe(true)

    const bound = rows.find((r) => r.alias === 'RPT_TemplatePrompt')
    const uses = resolveUnitUses({ unitId: bound.unit_id, usesTokens: ['RPT_TemplatePrompt', 'RPT_Static', 'ghost'], objects: aggregate, rows })
    expect(uses.filter((u) => u.name === 'RPT_TemplatePrompt')).toHaveLength(1)
    expect(uses.find((u) => u.name === 'RPT_Static')).toMatchObject({ resolved: true, object_type: 'report' })
    expect(uses.find((u) => u.name === 'ghost')).toEqual({ name: 'ghost', resolved: false })
  })

  it('keeps enriched creator metadata for both bound rows and unbound legacy uses', () => {
    const objects = { strategy_objects: [
      {
        name: 'CLONE', object_type: 'report', object_id: 'NEW_CLONE', target_location: '/Reports',
        open_url: 'https://library.example.test/app/P/NEW_CLONE', folder_path: '/Reports', source_oid: 'SOURCE_OID',
        project_id: 'P', role: 'clone creator', identity_source: 'object_result',
      },
      {
        name: 'LEGACY', object_type: 'report', object_id: 'LEGACY_OID', target_location: '/Reports',
        open_url: 'https://library.example.test/app/P/LEGACY_OID', folder_path: '/Reports', source_oid: 'LEGACY_SOURCE',
        project_id: 'P', role: 'legacy creator', identity_source: 'object_result',
      },
    ], standalone_files: [] }
    const rows = [{
      unit_id: 'u-1', alias: 'CLONE', role: 'clone of BASE', object_type: 'report', object_id: 'NEW_CLONE',
      folder_path: '/Reports', open_url: 'https://library.example.test/app/P/NEW_CLONE', source: 'clone',
      identity_source: 'object_result', resolved: true,
    }]

    const uses = resolveUnitUses({ unitId: 'u-1', usesTokens: ['CLONE', 'LEGACY'], objects, rows })

    expect(uses[0]).toMatchObject({ name: 'CLONE', role: 'clone creator', source_oid: 'SOURCE_OID', project_id: 'P' })
    expect(uses[1]).toMatchObject({ name: 'LEGACY', open_url: 'https://library.example.test/app/P/LEGACY_OID', folder_path: '/Reports', source_oid: 'LEGACY_SOURCE', project_id: 'P', role: 'legacy creator', identity_source: 'object_result' })
  })
})

describe('buildTestObjectsTable — edge states', () => {
  const MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'One' }],
    execution_units: [{ id: 'u-1', source_scenario_id: 'scenario-01' }, { id: 'u-2', source_scenario_id: 'scenario-01' }],
    checks: [
      { check_id: 'c1', unit_id: 'u-1', fixture_name: 'GHOST' },
      { check_id: 'c2', unit_id: 'u-1', fixture_name: 'GHOST' },
      { check_id: 'c3', unit_id: 'u-1', fixture_name: null },
      { check_id: 'c4', unit_id: 'u-2', fixture_name: 'DECIDED' },
    ],
  }

  it('leaves an alias bound in checks but absent from aggregate, manifest and candidates unresolved with dash cells and lists it in unresolved_aliases', () => {
    const { rows, unresolved_aliases } = buildTestObjectsTable({ coverageManifest: MANIFEST, testObjectsManifest: null, objects: null, unitIds: ['u-1'] })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      unit_id: 'u-1', source_scenario_id: 'scenario-01', alias: 'GHOST', role: 'base', title: 'GHOST', resolved: false,
      object_id: null, folder_path: null, open_url: null, source: 'unresolved', identity_source: null, status: null, decision: null,
    })
    expect(unresolved_aliases).toEqual(['GHOST'])
    expect(renderTestObjectsTableMd(rows)).toContain('| u-1 | GHOST | base (unresolved) | GHOST | — | — | — |')
  })

  it('falls back to the FIRST reuse-eligible candidate for a decided reuse row whose current has no oid', () => {
    const testObjectsManifest = { rows: [{
      alias: 'DECIDED', kind: 'strategy_object', object_type: 'report', decision: 'reuse_inventory',
      current: { status: 'pending', object_id: null, folder_path: null, reused_from_inventory: false },
      target: { name: 'DECIDED', folder_path: null },
      candidates: [
        { object_id: 'AAAA', folder_path: 'Not/Eligible', reuse_eligible: false },
        { object_id: 'BBBB', folder_path: 'Shared Reports/X', reuse_eligible: true },
        { object_id: 'CCCC', folder_path: 'Shared Reports/Y', reuse_eligible: true },
      ],
    }] }
    const { rows, unresolved_aliases } = buildTestObjectsTable({ coverageManifest: MANIFEST, testObjectsManifest, objects: { strategy_objects: [], standalone_files: [] }, unitIds: null })
    const decided = rows.find((r) => r.alias === 'DECIDED')
    expect(decided).toMatchObject({ unit_id: 'u-2', resolved: true, object_id: 'BBBB', identity_source: 'inventory_candidate', folder_path: '/Shared Reports/X', decision: 'reuse_inventory' })
    expect(unresolved_aliases).toEqual(['GHOST'])
  })

  it('renders no Test objects section and returns no rows when the run has no coverage manifest or the manifest is v3', () => {
    const none = buildTestObjectsTable({ coverageManifest: null, testObjectsManifest: null, objects: null })
    expect(none).toEqual({ rows: [], unresolved_aliases: [] })
    expect(renderTestObjectsTableMd(none.rows)).toBe('')

    const v3 = buildTestObjectsTable({
      coverageManifest: {
        coverage_contract_version: 3,
        execution_units: [{ unit_id: 'campaign_a:master', campaign_id: 'campaign_a' }],
        checks: [{ check_id: 'k1', campaign_id: 'campaign_a', fixture_name: 'FIX_A' }],
      },
      testObjectsManifest: null, objects: { strategy_objects: [{ name: 'FIX_A', object_id: 'F' }] },
    })
    expect(v3.rows).toEqual([])
    expect(renderTestObjectsTableMd(v3.rows)).toBe('')
  })

  it('escapes pipes in cells and renders one row per rows[] entry', () => {
    const rows = [{ unit_id: 'u|1', alias: 'A', role: 'base', source: 'created', title: 'T|x', object_id: 'ID', folder_path: '/F', open_url: 'https://h/app/P/ID' }]
    expect(renderTestObjectsTableMd(rows)).toBe(`${TABLE_HEADER}\n|---|---|---|---|---|---|---|\n| u\\|1 | A | base (created) | T\\|x | ID | /F | [open](https://h/app/P/ID) |\n`)
  })
})

describe('resolveOpenUrl / normalizeFolderPath (pure)', () => {
  it('resolveOpenUrl prefers the inventory row, substitutes the trailing oid for a clone of a base with a URL, and otherwise returns null', () => {
    const inventoryRows = [{ object_id: BASE_OID, open_url: BASE_URL }, { object_id: 'OTHER', open_url: 'https://h/app/P/OTHER' }]
    expect(resolveOpenUrl({ object_id: BASE_OID, inventoryRows })).toBe(BASE_URL)
    expect(resolveOpenUrl({ object_id: CLONE_OID, inventoryRows, baseRow: { object_id: BASE_OID, open_url: BASE_URL } })).toBe(CLONE_URL)
    // Case-insensitive segment match, trailing slash kept, only the LAST matching segment replaced.
    expect(resolveOpenUrl({ object_id: CLONE_OID, inventoryRows: [], baseRow: { object_id: BASE_OID.toLowerCase(), open_url: `${BASE_URL}/` } })).toBe(`${CLONE_URL}/`)
    expect(resolveOpenUrl({ object_id: CLONE_OID, inventoryRows: [], baseRow: { object_id: BASE_OID, open_url: 'https://h/app/P/NOT_THE_BASE' } })).toBeNull()
    expect(resolveOpenUrl({ object_id: null, inventoryRows, baseRow: { object_id: BASE_OID, open_url: BASE_URL } })).toBeNull()
    expect(resolveOpenUrl({ object_id: 'ZZZ', inventoryRows })).toBeNull()
    expect(resolveOpenUrl({ object_id: 'ZZZ', inventoryRows: [], baseRow: null })).toBeNull()
  })

  it('normalizeFolderPath maps both aggregate folder forms to one slashed form', () => {
    expect(normalizeFolderPath('Shared Reports/BCIN-9446')).toBe('/Shared Reports/BCIN-9446')
    expect(normalizeFolderPath('/Shared Reports/BCIN-9446/')).toBe('/Shared Reports/BCIN-9446')
    expect(normalizeFolderPath('/Shared Reports/BCIN-9446')).toBe('/Shared Reports/BCIN-9446')
    expect(normalizeFolderPath('  Shared Reports/A B ')).toBe('/Shared Reports/A B')
    expect(normalizeFolderPath(null)).toBeNull()
    expect(normalizeFolderPath('')).toBeNull()
    expect(normalizeFolderPath('/')).toBeNull()
  })
})

describe('preserveOpenUrls (pure — OD-S5-2)', () => {
  it('preserveOpenUrls re-attaches only open_url fields by index and leaves every other redacted string untouched', () => {
    const original = {
      run_id: 'R', environment: { url: 'https://tec-l-1.labs.microstrategy.com/L', user: 'u' },
      test_objects: [
        { unit_id: 'u-1', alias: 'A', open_url: 'https://tec-l-1.labs.microstrategy.com/L/app/P/A', folder_path: 'https://tec-l-1.labs.microstrategy.com/x' },
        { unit_id: 'u-2', alias: 'B', open_url: null },
      ],
      scenarios: [
        { scenario_id: 'u-1', observations: ['?authToken=SECRET'], uses: [{ name: 'A', open_url: 'https://tec-l-1.labs.microstrategy.com/L/app/P/A' }, { name: 'legacy', resolved: false }] },
      ],
    }
    const redacted = {
      run_id: 'R', environment: { url: 'https://[REDACTED_HOST]/L', user: 'u' },
      test_objects: [
        { unit_id: 'u-1', alias: 'A', open_url: 'https://[REDACTED_HOST]/L/app/P/A', folder_path: 'https://[REDACTED_HOST]/x' },
        { unit_id: 'u-2', alias: 'B', open_url: null },
      ],
      scenarios: [
        { scenario_id: 'u-1', observations: ['?authToken=[REDACTED]'], uses: [{ name: 'A', open_url: 'https://[REDACTED_HOST]/L/app/P/A' }, { name: 'legacy', resolved: false }] },
      ],
    }
    const snapshot = structuredClone(redacted)
    const out = preserveOpenUrls(redacted, original)

    expect(out.test_objects[0].open_url).toBe(original.test_objects[0].open_url)
    expect(out.test_objects[0].folder_path).toBe('https://[REDACTED_HOST]/x')
    expect(out.test_objects[1].open_url).toBeNull()
    expect(out.scenarios[0].uses[0].open_url).toBe(original.scenarios[0].uses[0].open_url)
    expect(out.scenarios[0].uses[1]).toEqual({ name: 'legacy', resolved: false })
    expect(out.environment.url).toBe('https://[REDACTED_HOST]/L')
    expect(out.scenarios[0].observations).toEqual(['?authToken=[REDACTED]'])
    expect(redacted).toEqual(snapshot)
    // A sidecar with no test_objects / uses keys is returned shape-for-shape.
    const bare = { run_id: 'R', scenarios: [{ scenario_id: 'x' }] }
    expect(preserveOpenUrls(bare, { run_id: 'R', scenarios: [{ scenario_id: 'x' }] })).toEqual(bare)
  })
})
