import { describe, it, expect } from 'vitest'
import { buildSecondaryGroups } from '../../lib/coverage-contract/fixtureGroups.mjs'
// Differential test below: fixtureForUnit here and resolveFixture there must never disagree.
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

// Three secondary execution units sharing (Library-Report, consumption, FixtureA),
// declared in the source order P2, P1, P3 (index 0, 1, 2).
const BINDINGS = [
  { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'FixtureA' },
  { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Date', fixture_name: 'FixtureA' },
  { source_scenario_id: 'scenario-03', dimension: 'metric-data-type', value: 'Date', fixture_name: 'FixtureA' },
]

function unit(sourceScenarioId, priority, checkId) {
  return {
    unitId: `${sourceScenarioId}--Library-Report--consumption`,
    sourceScenarioId,
    surface: 'Library-Report',
    mode: 'consumption',
    priority,
    dimension: 'metric-data-type',
    value: 'Date',
    checkId,
  }
}

describe('buildSecondaryGroups', () => {
  it('one group per (surface, mode, fixture); the P1 unit wins the canary regardless of declaration order', () => {
    const units = [
      unit('scenario-01', 'P2', 'check-p2'),
      unit('scenario-02', 'P1', 'check-p1'),
      unit('scenario-03', 'P3', 'check-p3'),
    ]
    const groups = buildSecondaryGroups(units, BINDINGS, {})
    expect(groups).toHaveLength(1)
    const [group] = groups
    expect(group.surface).toBe('Library-Report')
    expect(group.mode).toBe('consumption')
    expect(group.fixture).toBe('FixtureA')
    expect(group.canaryCheckId).toBe('check-p1')
    expect(group.requiredCheckIds).toEqual(['check-p1'])
    expect(group.conditionalCheckIds.sort()).toEqual(['check-p2', 'check-p3'])
  })

  it('source order breaks ties between equal priorities', () => {
    const units = [
      unit('scenario-01', 'P1', 'check-first'),
      unit('scenario-02', 'P1', 'check-second'),
    ]
    const groups = buildSecondaryGroups(units, BINDINGS, {})
    expect(groups[0].canaryCheckId).toBe('check-first')
    expect(groups[0].conditionalCheckIds).toEqual(['check-second'])
  })

  it('a secondary_required unit stays in requiredCheckIds even when it is not the canary', () => {
    const units = [
      unit('scenario-01', 'P2', 'check-p2'),
      unit('scenario-02', 'P1', 'check-p1'),
      unit('scenario-03', 'P3', 'check-p3'),
    ]
    const policy = { secondaryRequiredUnitIds: ['scenario-01--Library-Report--consumption'] }
    const groups = buildSecondaryGroups(units, BINDINGS, policy)
    const [group] = groups
    expect(group.canaryCheckId).toBe('check-p1')
    expect(group.requiredCheckIds.sort()).toEqual(['check-p1', 'check-p2'])
    expect(group.conditionalCheckIds).toEqual(['check-p3'])
  })

  it('an operator-promoted checkId stays in requiredCheckIds', () => {
    const units = [
      unit('scenario-01', 'P2', 'check-p2'),
      unit('scenario-02', 'P1', 'check-p1'),
    ]
    const policy = { promotedCheckIds: ['check-p2'] }
    const groups = buildSecondaryGroups(units, BINDINGS, policy)
    const [group] = groups
    expect(group.requiredCheckIds.sort()).toEqual(['check-p1', 'check-p2'])
    expect(group.conditionalCheckIds).toEqual([])
  })

  it('groups separately when surface, mode, or fixture differ', () => {
    const units = [
      unit('scenario-01', 'P1', 'check-a'),
      { ...unit('scenario-02', 'P1', 'check-b'), surface: 'BIWeb-Dashboard' },
      { ...unit('scenario-03', 'P1', 'check-c'), mode: 'authoring' },
    ]
    const groups = buildSecondaryGroups(units, BINDINGS, {})
    expect(groups).toHaveLength(3)
  })

  it('does not mutate its inputs', () => {
    const units = [unit('scenario-01', 'P1', 'check-a')]
    const unitsCopy = JSON.parse(JSON.stringify(units))
    const bindingsCopy = JSON.parse(JSON.stringify(BINDINGS))
    buildSecondaryGroups(units, BINDINGS, {})
    expect(units).toEqual(unitsCopy)
    expect(BINDINGS).toEqual(bindingsCopy)
  })

  it('returns an empty array for no units', () => {
    expect(buildSecondaryGroups([], BINDINGS, {})).toEqual([])
  })

  // Review fix 3: groupKey space-joined `${surface} ${mode} ${fixture}`. A surface
  // or mode value can legitimately contain a space, so two genuinely distinct
  // (surface, mode, fixture) triples can stringify to the same key and silently
  // merge into one group.
  it('does not merge two distinct (surface, mode, fixture) groups when surface/mode values contain the space joiner character', () => {
    const bindings = [
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', fixture_name: 'F' },
      { source_scenario_id: 's2', dimension: 'd2', value: 'v2', fixture_name: 'F' },
    ]
    // 'Library Report' + ' ' + 'A' + ' ' + 'F' === 'Library' + ' ' + 'Report A' + ' ' + 'F'
    // under a naive space-joined key — these must NOT collapse into one group.
    const units = [
      { unitId: 'u1', sourceScenarioId: 's1', surface: 'Library Report', mode: 'A', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'check-1' },
      { unitId: 'u2', sourceScenarioId: 's2', surface: 'Library', mode: 'Report A', priority: 'P1', dimension: 'd2', value: 'v2', checkId: 'check-2' },
    ]
    const groups = buildSecondaryGroups(units, bindings, {})
    expect(groups).toHaveLength(2)
  })

  // Groups key on (surface, mode, fixture), so fixtureForUnit MUST resolve the same
  // surface-scoped binding the manifest's checks resolve. If it did not, a unit's group
  // would carry a different fixture than its own check — and, worse, dashboard units
  // sharing one fixture collapse into a single group with a single canary, silently
  // demoting every other check to `conditional` (which never runs).
  it('groups a unit by the fixture bound for its own surface', () => {
    const bindings = [
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', fixture_name: 'RPT_Fixture' },
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_Fixture' },
    ]
    const units = [
      { unitId: 'u1', sourceScenarioId: 's1', surface: 'Library-Report', mode: 'consumption', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'check-1' },
      { unitId: 'u2', sourceScenarioId: 's1', surface: 'Library-Dashboard-ModernGridViz', mode: 'consumption', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'check-2' },
    ]
    const groups = buildSecondaryGroups(units, bindings, {})
    const bySurface = Object.fromEntries(groups.map((g) => [g.surface, g.fixture]))
    expect(bySurface['Library-Dashboard-ModernGridViz']).toBe('DSH_Fixture')
    expect(bySurface['Library-Report']).toBe('RPT_Fixture')
  })

  it('falls back to the surface-blind binding for a surface with no scoped binding', () => {
    const bindings = [
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', fixture_name: 'RPT_Fixture' },
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_Fixture' },
    ]
    const units = [
      { unitId: 'u1', sourceScenarioId: 's1', surface: 'Library-Report', mode: 'consumption', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'check-1' },
    ]
    expect(buildSecondaryGroups(units, bindings, {})[0].fixture).toBe('RPT_Fixture')
  })

  // fixtureForUnit and manifestBuilder's resolveFixture are two independent implementations
  // of one precedence rule. If they ever disagree, a unit's fixture-GROUP keys on a different
  // fixture than the unit's own CHECK carries — which silently demotes checks to `conditional`,
  // and conditional checks never run. Today the agreement rests on `surface ?? null`
  // normalization matching `=== ` then `== null`; nothing else pins it. This differential test
  // does, across the nullish shapes that would otherwise drift apart.
  it('resolves identically to manifestBuilder across every nullish binding-surface shape', () => {
    // Real browser surfaces only: a non-browser surface expands to an `unsupported` unit that
    // carries no checks, so there is nothing to compare. The drift risk lives on the BINDING's
    // surface field (absent vs null vs undefined vs ''), which is what varies below.
    const UNIT_SURFACES = ['Library-Report', 'Library-Dashboard-ModernGridViz']
    const M = { source_scenario_id: 's1', dimension: 'd1', value: 'v1' }
    const BINDING_SHAPES = [
      [{ ...M, fixture_name: 'BLIND' }],
      [{ ...M, surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'SCOPED' }],
      [{ ...M, fixture_name: 'BLIND' }, { ...M, surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'SCOPED' }],
      [{ ...M, surface: null, fixture_name: 'EXPLICIT_NULL' }],
      [{ ...M, surface: undefined, fixture_name: 'EXPLICIT_UNDEF' }],
      [{ ...M, surface: '', fixture_name: 'EMPTY' }],
      [{ ...M, fixture_name: 'BLIND' }, { ...M, surface: '', fixture_name: 'EMPTY' }],
      [{ ...M, fixture_name: null }],
      [{ ...M, fixture_name: 'BLIND' }, { ...M, surface: 'Library-Report', fixture_name: null }],
    ]

    for (const [i, bindings] of BINDING_SHAPES.entries()) {
      for (const surface of UNIT_SURFACES) {
        const unit = { unitId: 'u1', sourceScenarioId: 's1', surface, mode: 'authoring', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'c1' }
        const viaGroups = buildSecondaryGroups([unit], bindings, {})[0].fixture ?? null

        const manifest = buildManifest({
          parsedPlan: { scenarios: [{ id: 's1', title: 't', priority: 'P1', matrix: [{ surface, mode: 'authoring' }], iterates: [{ dimension: 'd1', values: ['v1'] }] }] },
          objectsToCreate: { standalone_files: [], strategy_objects: [], iteration_fixture_bindings: bindings },
          envBuildIdentity: {},
          policy: {},
          contractVersion: 2,
        })
        const viaManifest = manifest.checks[0].fixture_name ?? null

        expect({ shape: i, surface, resolved: viaGroups }).toEqual({ shape: i, surface, resolved: viaManifest })
      }
    }
  })

  // The canary-preservation property: distinct fixtures per dimension keep distinct
  // groups, so each keeps its own canary rather than collapsing to one.
  it('keeps one group per distinct dashboard fixture so each retains its own canary', () => {
    const bindings = [
      { source_scenario_id: 's1', dimension: 'd1', value: 'v1', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_DataTypes' },
      { source_scenario_id: 's2', dimension: 'd2', value: 'v2', surface: 'Library-Dashboard-ModernGridViz', fixture_name: 'DSH_Positions' },
    ]
    const units = [
      { unitId: 'u1', sourceScenarioId: 's1', surface: 'Library-Dashboard-ModernGridViz', mode: 'consumption', priority: 'P1', dimension: 'd1', value: 'v1', checkId: 'check-1' },
      { unitId: 'u2', sourceScenarioId: 's2', surface: 'Library-Dashboard-ModernGridViz', mode: 'consumption', priority: 'P1', dimension: 'd2', value: 'v2', checkId: 'check-2' },
    ]
    const groups = buildSecondaryGroups(units, bindings, {})
    expect(groups).toHaveLength(2)
    expect(groups.flatMap((g) => g.conditionalCheckIds)).toEqual([])
    expect(groups.map((g) => g.canaryCheckId).sort()).toEqual(['check-1', 'check-2'])
  })
})
