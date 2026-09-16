// Unit coverage for testObjectManifest.mjs — the pure qbt-test-objects-manifest/v1
// builder (S1.1 of docs/plans/qbt-object-manifest-continuation/s1-work-items.json).
// Driven by the sanitized bcin9446 shared fixture plus small synthetic aggregates
// for the branch rules the fixture does not exercise.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  KNOWN_DECISIONS,
  KNOWN_KINDS,
  buildTestObjectManifest,
  defaultDecisionFor,
  testObjectManifestDigest,
} from '../../lib/object-provisioning/testObjectManifest.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { entryIdentity } from '../../lib/object-provisioning/inventoryReuseDecision.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const fixtureInputs = () => ({
  aggregate: readFixture('objects_aggregate.json'),
  inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  scenarios: readFixture('scenarios.json'),
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const CLONE_BASES = new Set([
  'RPT_NormalObjectPrompt', 'RPT_TemplatePrompt', 'RPT_SqlView',
  'RPT_FlatGrid', 'RPT_Static', 'RPT_NotInUserLibrary',
])
const saveScenario = (id) => ({ id, title: 'save', steps: [{ action: 'Edit then Save', expected: 'stays saved' }] })
const readScenario = (id) => ({ id, title: 'read', steps: [{ action: 'Open the report', expected: 'grid renders' }] })
const rowFor = (manifest, alias) => manifest.rows.find((row) => row.alias === alias)

const appliedFixtureInputs = () => {
  const inputs = fixtureInputs()
  const { aggregate } = applyExclusiveClones({
    aggregate: inputs.aggregate,
    scenarios: inputs.scenarios,
    buildCreationSteps: buildCloneCreationSteps,
  })
  return { ...inputs, aggregate }
}

describe('buildTestObjectManifest', () => {
  it('builds one row per alias from the bcin9446 shared fixture with RPT_NormalObjectPrompt marked mutate and warned', () => {
    const inputs = fixtureInputs()
    const before = structuredClone(inputs)
    const manifest = buildTestObjectManifest(inputs)
    const again = buildTestObjectManifest(inputs)

    expect(manifest.schema_version).toBe(1)
    expect(manifest.run_id).toBe('BCIN-9446')
    expect(manifest.generated_at).toBe('2026-09-16T00:00:00.000Z')
    expect(manifest.rows).toHaveLength(26)
    expect(manifest.rows.some((row) => row.kind === 'missing')).toBe(false)
    expect(manifest.rows.map((row) => row.alias)).toEqual([...manifest.rows.map((row) => row.alias)].sort())

    const prompt = rowFor(manifest, 'RPT_NormalObjectPrompt')
    expect(prompt.bound_units).toHaveLength(74)
    expect(prompt.access).toBe('mutate')
    expect(prompt.mutating_scenario_count).toBeGreaterThanOrEqual(10)
    expect(prompt.isolation).toBe('shared')
    expect(prompt.decision).toBe('reuse_inventory')
    expect(prompt.decision).toBe(prompt.default_decision)
    expect(prompt.decision_source).toBe('default')
    expect(prompt.current.object_id).toBe(OID)
    expect(prompt.candidates.map((candidate) => candidate.object_id)).toContain(OID)

    const promptWarnings = manifest.warnings.filter((warning) => warning.code === 'SHARED_MUTABLE_FIXTURE' && warning.alias === 'RPT_NormalObjectPrompt')
    expect(promptWarnings).toHaveLength(1)
    expect(manifest.summary).toEqual({ rows: 26, reuse_inventory: 26, create_new: 0, unresolved: 0, mutating: manifest.summary.mutating })
    expect(manifest.summary.mutating).toBeGreaterThanOrEqual(1)
    expect(Object.keys(manifest.source).sort()).toEqual(['inventory_reuse_sha256', 'objects_sha256', 'scenarios_sha256'])

    expect(again).toEqual(manifest)
    expect(inputs).toEqual(before)
    const digest = testObjectManifestDigest(manifest)
    expect(digest).toMatch(/^[0-9a-f]{64}$/)
    expect(testObjectManifestDigest(again)).toBe(digest)
  })

  it('marks a required entry unresolved when an inventory candidate shares its identity but was not reused', () => {
    const aggregate = { strategy_objects: [{ name: 'RPT_Shared', object_type: 'report', reused_from_inventory: false, status: 'pending' }], standalone_files: [] }
    const inventoryManifest = { status: 'valid', candidates: [
      { name: 'rpt_shared', object_type: 'Report', object_id: OID, folder_path: 'Shared Reports/X', reuse_eligible: true, plan_fixture: null },
      { name: 'Other', object_type: 'report', object_id: 'F'.repeat(32), reuse_eligible: true, plan_fixture: null },
    ], selected: [], rejected: [] }
    const manifest = buildTestObjectManifest({ aggregate, inventoryManifest, scenarios: [], runId: 'r', generatedAt: 't' })
    const row = rowFor(manifest, 'RPT_Shared')
    expect(row.candidates).toEqual([{ object_id: OID, folder_path: 'Shared Reports/X', reuse_eligible: true, capability_evidence: [] }])
    expect(row.default_decision).toBe('unresolved')
    expect(row.decision).toBe('unresolved')
    expect(manifest.summary.unresolved).toBe(1)
  })

  it('matches an inventory candidate through plan_fixture when the identity differs', () => {
    const aggregate = { strategy_objects: [{ name: 'RPT_Alias', object_type: 'report', status: 'pending' }], standalone_files: [] }
    const inventoryManifest = { status: 'valid', candidates: [
      { name: 'Physical Name', object_type: 'report', object_id: OID, reuse_eligible: false, plan_fixture: 'RPT_Alias', capability_evidence: ['grid'] },
    ] }
    const row = rowFor(buildTestObjectManifest({ aggregate, inventoryManifest, scenarios: [], runId: 'r', generatedAt: 't' }), 'RPT_Alias')
    expect(row.candidates).toEqual([{ object_id: OID, folder_path: null, reuse_eligible: false, capability_evidence: ['grid'] }])
    expect(row.decision).toBe('unresolved')
  })

  it('marks a bound alias absent from the aggregate as kind missing and unresolved', () => {
    const aggregate = {
      strategy_objects: [{ name: 'RPT_Present', object_type: 'report', reused_from_inventory: true, object_id: OID, status: 'created' }],
      standalone_files: [],
      acceptance_fixture_bindings: [{ fixture_name: 'RPT_Ghost', source_scenario_id: 'scenario-01' }],
    }
    const manifest = buildTestObjectManifest({ aggregate, inventoryManifest: null, scenarios: [readScenario('scenario-01')], runId: 'r', generatedAt: 't' })
    expect(manifest.rows.map((row) => row.alias)).toEqual(['RPT_Ghost', 'RPT_Present'])
    const ghost = rowFor(manifest, 'RPT_Ghost')
    expect(ghost).toMatchObject({ kind: 'missing', object_type: null, current: null, decision: 'unresolved', evidence_status: 'none', candidates: [] })
    expect(ghost.bound_units).toEqual([{ source_scenario_id: 'scenario-01', binding_kind: 'acceptance' }])
    expect(ghost.target).toEqual({ name: 'RPT_Ghost', folder_path: null })
    expect(manifest.warnings).toContainEqual(expect.objectContaining({ code: 'MISSING_FIXTURE', alias: 'RPT_Ghost' }))
    expect(manifest.summary).toEqual({ rows: 2, reuse_inventory: 1, create_new: 0, unresolved: 1, mutating: 0 })
  })

  it('treats an absent inventory manifest as no candidates and never unresolved from inventory', () => {
    const aggregate = { strategy_objects: [{ name: 'RPT_New', object_type: 'report', status: 'pending', target_location: '/Shared Reports/New/' }], standalone_files: [] }
    const inputs = { aggregate, scenarios: [], runId: 'r', generatedAt: 't' }
    const absent = buildTestObjectManifest({ ...inputs, inventoryManifest: null })
    const invalid = buildTestObjectManifest({ ...inputs, inventoryManifest: { status: 'invalid', candidates: [{ name: 'RPT_New', object_type: 'report', object_id: OID, reuse_eligible: true }] } })
    for (const manifest of [absent, invalid]) {
      const row = rowFor(manifest, 'RPT_New')
      expect(row.candidates).toEqual([])
      expect(row.decision).toBe('create_new')
      expect(row.target).toEqual({ name: 'RPT_New', folder_path: '/Shared Reports/New/' })
      expect(row.evidence_status).toBe('none')
    }
    expect(absent.source.inventory_reuse_sha256).toBeNull()
    expect(invalid.source.inventory_reuse_sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('derives access from bound scenarios and warns once when scenarios are unavailable', () => {
    const aggregate = {
      strategy_objects: [{ name: 'RPT_Hot', object_type: 'report', reused_from_inventory: true, object_id: OID, status: 'created' }],
      standalone_files: [],
      iteration_fixture_bindings: ['s1', 's2', 's3', 's4'].map((id) => ({ fixture_name: 'RPT_Hot', source_scenario_id: id, dimension: 'd', value: 'v' })),
      acceptance_fixture_bindings: [{ fixture_name: 'RPT_Hot', source_scenario_id: 's1' }, { fixture_name: 'RPT_Hot', source_scenario_id: 's5' }],
    }
    const scenarios = [saveScenario('s1'), saveScenario('s2'), saveScenario('s3'), saveScenario('s4'), readScenario('s5')]
    const withScenarios = buildTestObjectManifest({ aggregate, inventoryManifest: null, scenarios, runId: 'r', generatedAt: 't' })
    const hot = rowFor(withScenarios, 'RPT_Hot')
    expect(hot).toMatchObject({ access: 'mutate', bound_scenario_count: 5, mutating_scenario_count: 4, evidence_status: 'advisory' })
    expect(hot.bound_units[0]).toEqual({ source_scenario_id: 's1', dimension: 'd', value: 'v', binding_kind: 'iteration' })
    expect(withScenarios.warnings).toEqual([expect.objectContaining({ code: 'SHARED_MUTABLE_FIXTURE', alias: 'RPT_Hot' })])
    expect(hot.warnings).toEqual(withScenarios.warnings)

    const without = buildTestObjectManifest({ aggregate, inventoryManifest: null, scenarios: null, runId: 'r', generatedAt: 't' })
    expect(rowFor(without, 'RPT_Hot')).toMatchObject({ access: 'read', mutating_scenario_count: 0 })
    expect(without.warnings.filter((warning) => warning.code === 'ACCESS_MODE_UNAVAILABLE')).toHaveLength(1)
    expect(without.source.scenarios_sha256).toBeNull()
  })

  it('keeps the first of two colliding aliases and records DUPLICATE_ALIAS', () => {
    const aggregate = { standalone_files: [{ name: 'data.csv', object_type: 'csv', status: 'pending' }], strategy_objects: [
      { name: 'RPT_Dup', object_type: 'report', reused_from_inventory: true, status: 'created', object_id: OID },
      { name: 'rpt_dup', object_type: 'report', status: 'pending' },
      { name: 'RPT_Dup', object_type: 'dashboard', status: 'pending' },
    ] }
    const manifest = buildTestObjectManifest({ aggregate, inventoryManifest: null, scenarios: [], runId: 'r', generatedAt: 't' })
    expect(manifest.rows.map((row) => [row.alias, row.kind])).toEqual([['RPT_Dup', 'strategy_object'], ['data.csv', 'standalone_file']])
    expect(rowFor(manifest, 'RPT_Dup')).toMatchObject({ object_type: 'report', decision: 'reuse_inventory' })
    expect(manifest.warnings.filter((warning) => warning.code === 'DUPLICATE_ALIAS').map((warning) => warning.alias)).toEqual(['rpt_dup', 'RPT_Dup'])
  })

  it('digest is stable across calls and changes when generated_at changes', () => {
    const inputs = fixtureInputs()
    const first = testObjectManifestDigest(buildTestObjectManifest(inputs))
    const second = testObjectManifestDigest(buildTestObjectManifest(inputs))
    const later = testObjectManifestDigest(buildTestObjectManifest({ ...inputs, generatedAt: '2026-09-17T00:00:00.000Z' }))
    expect(first).toBe(second)
    expect(later).not.toBe(first)
  })

  it('builds clone rows and a diversity section over the exclusive-clone-applied bcin9446 aggregate with zero shared-mutable warnings', () => {
    const applied = appliedFixtureInputs()
    const manifest = buildTestObjectManifest(applied)
    const clones = manifest.rows.filter((row) => row.kind === 'clone')

    expect(manifest.rows).toHaveLength(59)
    expect(clones).toHaveLength(33)
    for (const clone of clones) {
      expect(clone).toMatchObject({
        kind: 'clone',
        source: 'clone',
        isolation: 'exclusive',
        isolation_source: 'derived',
        candidates: [],
        decision: 'clone_from_inventory',
      })
      expect(CLONE_BASES.has(clone.clone_of)).toBe(true)
    }

    const prompt = rowFor(manifest, 'RPT_NormalObjectPrompt')
    expect(prompt).toMatchObject({
      isolation: 'shared',
      isolation_source: null,
      clone_count: 22,
      access: 'read',
    })
    expect(prompt.bound_units.map((unit) => unit.source_scenario_id)).not.toContain('scenario-36')

    expect(rowFor(manifest, 'RPT_NormalObjectPrompt__x36').clone_owner)
      .toEqual({ scenario_id: 'scenario-36', surface: null })
    expect(manifest.warnings.filter((warning) => warning.code === 'SHARED_MUTABLE_FIXTURE')).toHaveLength(0)
    expect(manifest.diversity.clone_count).toBe(33)
    expect(manifest.diversity.bases.find((base) => base.alias === 'RPT_NormalObjectPrompt')).toEqual({
      alias: 'RPT_NormalObjectPrompt',
      clone_count: 22,
      shared_reader_count: 20,
      forced_shared_mutators: 0,
    })
    expect(KNOWN_DECISIONS).toContain('clone_from_inventory')
    expect(KNOWN_KINDS).toContain('clone')
    expect(rowFor(manifest, 'RPT_SqlView')).toMatchObject({ bound_scenario_count: 0, access: 'read' })

    const unapplied = buildTestObjectManifest(fixtureInputs())
    expect(unapplied.rows).toHaveLength(26)
    expect(unapplied.warnings.filter((warning) => warning.code === 'SHARED_MUTABLE_FIXTURE')).toHaveLength(2)
    expect(unapplied.diversity.clone_count).toBe(0)
    expect(unapplied.summary).toEqual({
      rows: 26, reuse_inventory: 26, create_new: 0, unresolved: 0, mutating: unapplied.summary.mutating,
    })
  })

  it('keeps SHARED_MUTABLE_FIXTURE (threshold 3) for a base bound by four mutating scenarios declared shared and mints nothing for them', () => {
    const bindings = ['s1', 's2', 's3', 's4'].map((id) => ({ fixture_name: 'RPT_Hot', source_scenario_id: id }))
    const aggregate = {
      strategy_objects: [{ name: 'RPT_Hot', object_type: 'report', reused_from_inventory: true, object_id: OID, status: 'created' }],
      standalone_files: [],
      iteration_fixture_bindings: bindings,
    }
    const scenarios = ['s1', 's2', 's3', 's4'].map((id) => ({
      id, fixture_isolation: 'shared', steps: [{ action: 'Edit then Save', expected: 'stays saved' }],
    }))
    const { aggregate: applied, changes } = applyExclusiveClones({
      aggregate, scenarios, buildCreationSteps: buildCloneCreationSteps,
    })
    expect(changes.minted).toEqual([])
    expect(applied.strategy_objects.some((entry) => entry.source === 'clone')).toBe(false)

    const withFour = buildTestObjectManifest({
      aggregate: applied, inventoryManifest: null, scenarios, runId: 'r', generatedAt: 't',
    })
    expect(withFour.warnings).toEqual([expect.objectContaining({ code: 'SHARED_MUTABLE_FIXTURE', alias: 'RPT_Hot' })])

    const withThree = buildTestObjectManifest({
      aggregate: { ...aggregate, iteration_fixture_bindings: bindings.slice(0, 3) },
      inventoryManifest: null,
      scenarios: scenarios.slice(0, 3),
      runId: 'r',
      generatedAt: 't',
    })
    expect(withThree.warnings.filter((warning) => warning.code === 'SHARED_MUTABLE_FIXTURE')).toEqual([])
  })
})

describe('defaultDecisionFor and shared constants', () => {
  it('exports the Stage 1 decision vocabulary', () => {
    expect(KNOWN_DECISIONS).toEqual(['reuse_inventory', 'create_new', 'operator_provided', 'unresolved', 'clone_from_inventory'])
    expect(Object.isFrozen(KNOWN_DECISIONS)).toBe(true)
  })

  it('prefers reused_from_inventory, then missing, then candidate presence', () => {
    expect(defaultDecisionFor({ kind: 'strategy_object', entry: { reused_from_inventory: true }, candidates: [] })).toBe('reuse_inventory')
    expect(defaultDecisionFor({ kind: 'missing', entry: null, candidates: [] })).toBe('unresolved')
    expect(defaultDecisionFor({ kind: 'strategy_object', entry: { reused_from_inventory: false }, candidates: [{ object_id: OID }] })).toBe('unresolved')
    expect(defaultDecisionFor({ kind: 'strategy_object', entry: {}, candidates: [] })).toBe('create_new')
  })

  it('entryIdentity is the lower-cased type:name key shared with inventory reuse', () => {
    expect(entryIdentity({ object_type: ' Report ', name: 'RPT_X' })).toBe('report:rpt_x')
    expect(entryIdentity({})).toBe(':')
  })
})
