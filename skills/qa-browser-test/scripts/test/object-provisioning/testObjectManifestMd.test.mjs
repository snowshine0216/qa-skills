// Unit coverage for testObjectManifestMd.mjs — the human-facing render of a
// qbt-test-objects-manifest/v1 document and the parse-back of its Decision
// column into qbt-test-objects-decisions/v1 (S1.2). Pure round-trip over the
// bcin9446 shared fixture plus fail-closed cases for every invalid edit.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  decisionsDifferFromDefaults,
  parseTestObjectDecisions,
  renderTestObjectManifestMd,
} from '../../lib/object-provisioning/testObjectManifestMd.mjs'
import { KNOWN_DECISIONS, buildTestObjectManifest, testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))
const HEADER = '| Alias | Kind | Scope | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |'
const PRE_S3_HEADER = '| Alias | Kind | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |'
const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const DECIDED_AT = '2026-09-16T01:00:00.000Z'

const fixtureManifest = () => buildTestObjectManifest({
  aggregate: readFixture('objects_aggregate.json'),
  inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  scenarios: readFixture('scenarios.json'),
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

const appliedFixtureManifest = () => {
  const aggregate = readFixture('objects_aggregate.json')
  const scenarios = readFixture('scenarios.json')
  return buildTestObjectManifest({
    aggregate: applyExclusiveClones({
      aggregate, scenarios, buildCreationSteps: buildCloneCreationSteps,
    }).aggregate,
    inventoryManifest: readFixture('inventory_reuse_manifest.json'),
    scenarios,
    runId: 'BCIN-9446',
    generatedAt: '2026-09-16T00:00:00.000Z',
  })
}

const smallManifest = () => buildTestObjectManifest({
  aggregate: {
    strategy_objects: [
      { name: 'RPT_A', object_type: 'report', reused_from_inventory: true, object_id: OID, status: 'created', folder_path: 'Shared Reports/X' },
      { name: 'RPT_B', object_type: 'report', status: 'pending' },
    ],
    standalone_files: [],
  },
  inventoryManifest: null,
  scenarios: [],
  runId: 'small',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

const rowLine = (markdown, alias) => markdown.split('\n').find((line) => line.startsWith(`| ${alias} |`))
const replaceRow = (markdown, alias, transform) => markdown.split('\n')
  .map((line) => (line.startsWith(`| ${alias} |`) ? transform(line) : line)).join('\n')
const swapDecision = (line, token) => line.replace(/`[a-z_]+`/, `\`${token}\``)
const withNote = (line, note) => line.replace(/\|\s*\|$/, `| ${note} |`)
const expectInvalid = (fn, alias) => {
  let thrown = null
  try { fn() } catch (error) { thrown = error }
  expect(thrown).toBeInstanceOf(Error)
  expect(thrown.code).toBe('TEST_OBJECTS_DECISION_INVALID')
  expect(thrown.message).toContain(alias)
}

describe('renderTestObjectManifestMd / parseTestObjectDecisions', () => {
  it('renders the manifest table and parses the decision column back to identical decisions', () => {
    const manifest = fixtureManifest()
    const before = structuredClone(manifest)
    const markdown = renderTestObjectManifestMd(manifest)

    expect(markdown).toContain(HEADER)
    expect(markdown.split('\n')[0]).toContain('BCIN-9446')
    expect(markdown).toContain(manifest.source.objects_sha256)
    expect(markdown).toContain('SHARED_MUTABLE_FIXTURE')
    for (const decision of KNOWN_DECISIONS) expect(markdown).toContain(`\`${decision}\``)
    expect(markdown).toContain('oid=<32hex> folder=<path>')
    const prompt = rowLine(markdown, 'RPT_NormalObjectPrompt')
    expect(prompt).toContain('`reuse_inventory`')
    expect(prompt).toContain('| mutate |')
    expect(prompt).toContain('| shared |')
    expect(prompt).toMatch(/\| 42 scenarios \(\d+ mutating\): (scenario-\d+, ){8}… \|/)
    expect(prompt).toContain(OID)

    const parsed = parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT })
    expect(parsed).toMatchObject({ schema_version: 1, decided_by: 'operator', decided_at: DECIDED_AT })
    expect(parsed.manifest_sha256).toBe(testObjectManifestDigest(manifest))
    expect(parsed.decisions).toHaveLength(26)
    expect(parsed.decisions.map(({ alias, decision }) => [alias, decision]))
      .toEqual(manifest.rows.map(({ alias, decision }) => [alias, decision]))
    expect(parsed.decisions.every((entry) => !('object_id' in entry) && !('note' in entry))).toBe(true)
    expect(decisionsDifferFromDefaults(parsed, manifest)).toBe(false)
    expect(manifest).toEqual(before)

    const edited = replaceRow(markdown, 'RPT_NormalObjectPrompt', (line) => swapDecision(line, 'create_new'))
    const reparsed = parseTestObjectDecisions(edited, manifest, { decidedAt: DECIDED_AT })
    expect(reparsed.decisions.find((entry) => entry.alias === 'RPT_NormalObjectPrompt').decision).toBe('create_new')
    expect(decisionsDifferFromDefaults(reparsed, manifest)).toBe(true)
  })

  it('renders (none) for an empty warnings list and a missing row without a current state', () => {
    const manifest = buildTestObjectManifest({
      aggregate: { strategy_objects: [], standalone_files: [], acceptance_fixture_bindings: [{ fixture_name: 'RPT_Ghost', source_scenario_id: 's1' }] },
      inventoryManifest: null, scenarios: [{ id: 's1', steps: [] }], runId: 'r', generatedAt: 't',
    })
    const markdown = renderTestObjectManifestMd({ ...manifest, warnings: [] })
    expect(markdown).toMatch(/## Warnings\n\n\(none\)/)
    expect(rowLine(markdown, 'RPT_Ghost')).toContain('| missing |')
    expect(rowLine(markdown, 'RPT_Ghost')).toContain('`unresolved`')
    expect(rowLine(markdown, 'RPT_Ghost')).toContain('1 scenarios (0 mutating): s1')
  })

  it('throws TEST_OBJECTS_DECISION_INVALID for an unknown decision token', () => {
    const manifest = smallManifest()
    const markdown = replaceRow(renderTestObjectManifestMd(manifest), 'RPT_B', (line) => swapDecision(line, 'clone_it'))
    expectInvalid(() => parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT }), 'RPT_B')
  })

  it('throws TEST_OBJECTS_DECISION_INVALID when operator_provided has no oid note', () => {
    const manifest = smallManifest()
    const markdown = replaceRow(renderTestObjectManifestMd(manifest), 'RPT_B', (line) => swapDecision(line, 'operator_provided'))
    expectInvalid(() => parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT }), 'RPT_B')
    const shortOid = replaceRow(markdown, 'RPT_B', (line) => withNote(line, 'oid=ABC123'))
    expectInvalid(() => parseTestObjectDecisions(shortOid, manifest, { decidedAt: DECIDED_AT }), 'RPT_B')
  })

  it('throws TEST_OBJECTS_DECISION_INVALID when a manifest row is missing from the table', () => {
    const manifest = smallManifest()
    const markdown = renderTestObjectManifestMd(manifest).split('\n').filter((line) => !line.startsWith('| RPT_B |')).join('\n')
    expectInvalid(() => parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT }), 'RPT_B')
  })

  it('throws TEST_OBJECTS_DECISION_INVALID when the table names an alias the manifest lacks', () => {
    const manifest = smallManifest()
    const markdown = replaceRow(renderTestObjectManifestMd(manifest), 'RPT_B', (line) => `${line}\n${line.replace('| RPT_B |', '| RPT_Stranger |')}`)
    expectInvalid(() => parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT }), 'RPT_Stranger')
    const noTable = '# nothing here\n\nno table at all\n'
    expectInvalid(() => parseTestObjectDecisions(noTable, manifest, { decidedAt: DECIDED_AT }), 'RPT_A')
  })

  it('parses oid= and folder= notes into object_id and folder_path', () => {
    const manifest = smallManifest()
    const oid = 'ABCDEF0123456789ABCDEF0123456789'
    const markdown = replaceRow(renderTestObjectManifestMd(manifest), 'RPT_B', (line) => withNote(
      swapDecision(line, 'operator_provided'), `confirmed by Xu oid=${oid} folder=Shared Reports/BCIN-9446 Sub Folder`,
    ))
    const parsed = parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT })
    expect(parsed.decisions.find((entry) => entry.alias === 'RPT_B')).toEqual({
      alias: 'RPT_B', decision: 'operator_provided', object_id: oid, folder_path: 'Shared Reports/BCIN-9446 Sub Folder', note: 'confirmed by Xu',
    })
    expect(parsed.decisions.find((entry) => entry.alias === 'RPT_A')).toEqual({ alias: 'RPT_A', decision: 'reuse_inventory' })
    expect(decisionsDifferFromDefaults(parsed, manifest)).toBe(true)
  })

  it('decisionsDifferFromDefaults compares alias by alias against manifest.rows', () => {
    const manifest = smallManifest()
    const same = { decisions: [{ alias: 'RPT_A', decision: 'reuse_inventory' }, { alias: 'RPT_B', decision: 'create_new' }] }
    const flipped = { decisions: [{ alias: 'RPT_A', decision: 'create_new' }, { alias: 'RPT_B', decision: 'create_new' }] }
    expect(decisionsDifferFromDefaults(same, manifest)).toBe(false)
    expect(decisionsDifferFromDefaults(flipped, manifest)).toBe(true)
  })

  it('renders the Fixture diversity section and clone rows and round-trips 59 decisions', () => {
    const manifest = appliedFixtureManifest()
    const markdown = renderTestObjectManifestMd(manifest)
    expect(markdown).toContain('## Fixture diversity')
    expect(markdown).toMatch(/## Warnings[\s\S]*## Fixture diversity[\s\S]*## Test objects/)
    expect(markdown).toContain('| Base | Mutating scenarios | Clones minted | Shared readers | Forced shared |')
    const cloneLine = rowLine(markdown, 'RPT_NormalObjectPrompt__x36')
    expect(cloneLine).toContain('| clone |')
    expect(cloneLine).toContain('| exclusive |')
    expect(cloneLine).toContain('1 scenario (1 mutating): scenario-36')
    expect(cloneLine).toContain('`clone_from_inventory`')

    const parsed = parseTestObjectDecisions(markdown, manifest)
    expect(parsed.decisions).toHaveLength(59)
    expect(Object.fromEntries(parsed.decisions.map((entry) => [entry.alias, entry.decision])))
      .toEqual(Object.fromEntries(manifest.rows.map((row) => [row.alias, row.decision])))
  })

  it('throws TEST_OBJECTS_DECISION_INVALID for reuse_inventory on a clone row and clone_from_inventory on a base row', () => {
    const manifest = {
      schema_version: 1,
      rows: [
        { alias: 'RPT_A', kind: 'strategy_object', decision: 'reuse_inventory' },
        { alias: 'RPT_A__x01', kind: 'clone', decision: 'clone_from_inventory' },
      ],
    }
    const markdown = [
      PRE_S3_HEADER,
      `|${['Alias', 'Kind', 'Type', 'Access', 'Isolation', 'Scenarios', 'Current', 'Candidates', 'Decision', 'Note'].map(() => '---').join('|')}|`,
      '| RPT_A | strategy_object | report | read | shared | 0 scenarios (0 mutating) | — | none | `reuse_inventory` | |',
      '| RPT_A__x01 | clone | report | mutate | exclusive | 1 scenario (1 mutating): scenario-01 | — | none | `clone_from_inventory` | |',
    ].join('\n')
    expectInvalid(() => parseTestObjectDecisions(
      replaceRow(markdown, 'RPT_A__x01', (line) => swapDecision(line, 'reuse_inventory')),
      manifest,
    ), 'RPT_A__x01')
    expectInvalid(() => parseTestObjectDecisions(
      replaceRow(markdown, 'RPT_A', (line) => swapDecision(line, 'clone_from_inventory')),
      manifest,
    ), 'RPT_A')
  })

  it('renders a Scope column and round-trips a deferred row\'s decision', () => {
    const manifest = {
      schema_version: 1,
      run_id: 'scoped',
      generated_at: DECIDED_AT,
      source: {},
      summary: { rows: 2, reuse_inventory: 0, create_new: 1, unresolved: 0, mutating: 1 },
      diversity: { clone_count: 1, mutating_scenario_count: 1, bases: [] },
      warnings: [],
      rows: [
        {
          alias: 'RPT_A', kind: 'strategy_object', object_type: 'report', access: 'read',
          isolation: 'shared', bound_units: [], mutating_scenario_count: 0, current: null,
          candidates: [], decision: 'create_new',
        },
        {
          alias: 'RPT_A__x36', kind: 'clone', object_type: 'report', access: 'mutate',
          isolation: 'exclusive', bound_units: [{ source_scenario_id: 'scenario-36' }],
          mutating_scenario_count: 1, current: null, candidates: [],
          decision: 'clone_from_inventory', scope: 'deferred',
        },
      ],
    }
    const markdown = renderTestObjectManifestMd(manifest)
    expect(markdown).toContain('| Alias | Kind | Scope | Type |')
    expect(rowLine(markdown, 'RPT_A')).toContain('| selected |')
    expect(rowLine(markdown, 'RPT_A__x36')).toContain('| deferred |')
    const parsed = parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT })
    expect(parsed.decisions.find((entry) => entry.alias === 'RPT_A__x36')).toEqual({
      alias: 'RPT_A__x36', decision: 'clone_from_inventory',
    })
    expect(parsed.decisions.find((entry) => entry.alias === 'RPT_A').decision).toBe('create_new')
  })

  it('parseTestObjectDecisions accepts a pre-S3 table without the Scope column', () => {
    const manifest = {
      schema_version: 1,
      rows: [
        { alias: 'RPT_A', kind: 'strategy_object', decision: 'reuse_inventory' },
        { alias: 'RPT_B', kind: 'strategy_object', decision: 'create_new' },
      ],
    }
    const markdown = [
      '| Alias | Kind | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |',
      '|---|---|---|---|---|---|---|---|---|---|',
      '| RPT_A | strategy_object | report | read | shared | 0 scenarios (0 mutating) | — | none | `reuse_inventory` | |',
      '| RPT_B | strategy_object | report | read | shared | 0 scenarios (0 mutating) | — | none | `create_new` | |',
    ].join('\n')
    const parsed = parseTestObjectDecisions(markdown, manifest, { decidedAt: DECIDED_AT })
    expect(parsed.decisions).toEqual([
      { alias: 'RPT_A', decision: 'reuse_inventory' },
      { alias: 'RPT_B', decision: 'create_new' },
    ])
  })
})
