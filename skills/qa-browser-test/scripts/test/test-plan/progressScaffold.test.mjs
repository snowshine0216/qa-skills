import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { buildProgressHeader, renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'
import { validateUnitBlock } from '../../lib/progress-tracking/progressFragment.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const matrixFixture = () => JSON.parse(readFileSync(join(HERE, '..', 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))

// Small, self-contained manifest shaped like coverage-contract/manifestBuilder.mjs's
// real output (Task 3 shape) — enough fields for buildProgressHeader/renderUnitScaffold,
// no dependency on the manifest builder pipeline itself.
function baseManifest(overrides = {}) {
  return {
    source_scenarios: [
      { id: 'scenario-04', title: 'Metric data type formatting', priority: 'P1' },
    ],
    execution_units: [
      { id: 'scenario-04--Library-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'scenario-04--Library-Report--consumption', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'scenario-04--Workstation-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Workstation-Report', mode: 'authoring', kind: 'unsupported', coverage_depth: null },
    ],
    checks: [
      { check_id: 'chk-1', unit_id: 'scenario-04--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
      { check_id: 'chk-2', unit_id: 'scenario-04--Library-Report--authoring', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
      { check_id: 'chk-3', unit_id: 'scenario-04--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    ],
    dependencies: [
      { from: 'scenario-04--Library-Report--authoring', to: 'scenario-04--Library-Report--consumption', type: 'requires_artifact' },
    ],
    expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 1, checks: 3 },
    content_hash: 'test-hash',
    ...overrides,
  }
}

const ENV_INFO = { url: 'https://test.example.com/Library/', user: 'testuser', project: 'BCIN-2681' }

const MULTI_ENV_INFO = {
  envs: {
    library: { urls: { default: 'https://lib.com/MicroStrategyLibrary' }, users: { admin: { user: 'mstr1', pass_env: 'X' } } },
  },
  project: 'BCIN-2681',
}

const LEGACY_OBJECTS = {
  standalone_files: [{ name: 'test_prompt_3col.csv', target_path: 'x', when_to_use: 'y' }],
  strategy_objects: [{ name: 'QA-AttrQual-Category-Dashboard', object_type: 'dashboard', when_to_use: 'z' }],
}

describe('buildProgressHeader', () => {
  it('includes the title from envInfo.project', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: null })
    expect(header).toContain('# Test Progress — BCIN-2681')
  })

  it('includes the coverage_contract_version marker', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: null })
    expect(header).toContain('<!-- coverage_contract_version: 2 -->')
  })

  it('renders an exact-name prerequisite summary from legacy objects_to_create shape', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: LEGACY_OBJECTS })
    expect(header).toContain('test_prompt_3col.csv')
    expect(header).toContain('QA-AttrQual-Category-Dashboard')
  })

  it('renders an exact-name prerequisite summary from sub-object-v1 (matrix) objects_to_create shape', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: matrixFixture() })
    expect(header).toContain('QA-BCED4819-TestBench')
  })

  it('renders "(none)" for the prerequisite summary when objects is null', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: null })
    expect(header).toContain('## Prerequisites')
    expect(header).toMatch(/## Prerequisites\s*\n\s*\(none\)/)
  })

  it('renders the Environment Pool table when envInfo.envs is present', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: MULTI_ENV_INFO, objects: null })
    expect(header).toContain('## Environment Pool')
    expect(header).toContain('| library | default | admin |')
  })

  it('omits the Environment Pool block for legacy (flat url/user) envInfo', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: null })
    expect(header).not.toContain('## Environment Pool')
  })

  it('renders the Unsupported Execution Units table with unsupported rows', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: null })
    expect(header).toContain('## Unsupported Execution Units')
    expect(header).toContain('Workstation-Report')
    expect(header).toContain('execution: manual')
  })

  it('renders "(none)" for Unsupported Execution Units when there are none', () => {
    const manifest = baseManifest({ execution_units: baseManifest().execution_units.filter((u) => u.kind === 'browser') })
    const header = buildProgressHeader({ manifest, envInfo: ENV_INFO, objects: null })
    expect(header).toContain('## Unsupported Execution Units')
    expect(header).toMatch(/## Unsupported Execution Units\s*\n\s*\(none\)/)
  })

  it('NEVER persists a Status Summary — summaries are derived, not stored (plan-shared-context.md)', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: ENV_INFO, objects: LEGACY_OBJECTS })
    expect(header).not.toContain('## Status Summary')
    expect(header).not.toMatch(/^- Total:/m)
    expect(header).not.toMatch(/^- Pending:/m)
  })

  it('ends with exactly one trailing LF', () => {
    const header = buildProgressHeader({ manifest: baseManifest(), envInfo: MULTI_ENV_INFO, objects: LEGACY_OBJECTS })
    expect(header.endsWith('\n')).toBe(true)
    expect(header.endsWith('\n\n')).toBe(false)
  })
})

describe('renderUnitScaffold', () => {
  const manifest = baseManifest()
  const unit = manifest.execution_units[0] // scenario-04--Library-Report--authoring (master)
  const secondaryUnit = manifest.execution_units[1] // consumption (secondary)

  it('begins with the unit anchor comment', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text.startsWith(`<!-- unit: ${unit.id} -->\n`)).toBe(true)
  })

  it('the H3 header carries the unit id, source scenario title, and surface/mode', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain(`### ${unit.id} — Metric data type formatting (Library-Report/authoring)`)
  })

  it('owns a pending status by default', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('**Status:** ⏳ Pending')
  })

  it('owns the coverage depth from the manifest', () => {
    expect(renderUnitScaffold(unit, manifest)).toContain('**Coverage depth:** master')
    expect(renderUnitScaffold(secondaryUnit, manifest)).toContain('**Coverage depth:** secondary')
  })

  it('owns the fixture name(s) bound to this unit\'s checks', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('**Fixture:** QA-MetricType-Report')
  })

  it('renders "(none)" fixture when the unit has no bound checks', () => {
    const lonelyUnit = { id: 'scenario-09--Library-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }
    const text = renderUnitScaffold(lonelyUnit, manifest)
    expect(text).toContain('**Fixture:** (none)')
  })

  it('owns the dependency line from the manifest\'s typed dependency graph', () => {
    const text = renderUnitScaffold(secondaryUnit, manifest)
    expect(text).toContain(`**Depends on:** ${unit.id} (requires_artifact)`)
  })

  it('renders "(none)" depends-on for a unit with no incoming edges', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('**Depends on:** (none)')
  })

  it('pre-seeds a planner-fillable Setup checkbox placeholder', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toMatch(/\*\*Setup:\*\*\n1\. \[ \]/)
  })

  it('owns the immutable Checks list, one line per check_id verbatim', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('**Checks:**')
    expect(text).toContain('- [ ] `chk-1` metric-data-type = Date (fixture: QA-MetricType-Report)')
    expect(text).toContain('- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)')
  })

  it('renders "(none)" checks for a unit with no bound checks', () => {
    const lonelyUnit = { id: 'scenario-09--Library-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }
    const text = renderUnitScaffold(lonelyUnit, manifest)
    expect(text).toContain('**Checks:**\n(none)')
  })

  it('falls back to the source_scenario_id as title when the manifest has no matching source_scenarios entry', () => {
    const orphanUnit = { id: 'scenario-99--Library-Report--authoring', source_scenario_id: 'scenario-99', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }
    const text = renderUnitScaffold(orphanUnit, manifest)
    expect(text).toContain('### scenario-99--Library-Report--authoring — scenario-99 (Library-Report/authoring)')
  })

  it('round-trips through Task 10\'s fragment grammar — validateUnitBlock accepts renderUnitScaffold output verbatim', () => {
    for (const u of manifest.execution_units.filter((x) => x.kind === 'browser')) {
      const text = renderUnitScaffold(u, manifest)
      expect(validateUnitBlock(text, u.id)).toBe(true)
    }
  })

  it('ends with exactly one trailing LF (grammar requirement)', () => {
    const text = renderUnitScaffold(unit, manifest)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
  })

  it('matches Task 10\'s renderScaffold(unit, manifest) 2-arg signature — no third scenarioTitleById argument required', () => {
    expect(renderUnitScaffold.length).toBe(2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 (fix A3 part 3) — render schema-2 ACCEPTANCE checks (check_kind:
// 'acceptance', action/expected, no dimension/value) distinctly from ITERATION
// checks. Reproduces the defect the Task 7 reviewer flagged: formatChecksList's
// single `${c.dimension} = ${c.value}` template rendered an acceptance check as
// literally "`<sha>` undefined = undefined" because acceptance checks carry no
// dimension/value property at all.
// ─────────────────────────────────────────────────────────────────────────────
describe('renderUnitScaffold — acceptance checks (Task 8)', () => {
  const ACCEPTANCE_UNIT_ID = 'scenario-05--Library-Report--authoring'
  const SECONDARY_UNIT_ID = 'scenario-05--Library-Report--consumption'

  function acceptanceManifest() {
    return {
      source_scenarios: [{ id: 'scenario-05', title: 'Prompted dossier import', priority: 'P1' }],
      execution_units: [
        { id: ACCEPTANCE_UNIT_ID, source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
        { id: SECONDARY_UNIT_ID, source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      ],
      checks: [
        {
          check_id: 'acc-1', check_kind: 'acceptance', unit_id: ACCEPTANCE_UNIT_ID,
          action: 'Click Run', expected: 'The dossier renders the filtered grid', fixture_name: null,
        },
        {
          check_id: 'acc-2', check_kind: 'acceptance', unit_id: ACCEPTANCE_UNIT_ID,
          action: 'Select "Books" from the category prompt', expected: 'The grid filters to Books rows only',
          fixture_name: 'QA-Prompted-Dossier',
        },
        // The pre-existing null-dimension parity-canary ITERATION check that coexists on
        // a zero-iteration scenario's SECONDARY unit (buildSecondaryCandidates' member
        // fallback) — must render EXACTLY as it did before this task (byte-stable).
        { check_id: 'iter-null', check_kind: 'iteration', unit_id: SECONDARY_UNIT_ID, dimension: null, value: null, fixture_name: null },
        {
          check_id: 'acc-3', check_kind: 'acceptance', unit_id: SECONDARY_UNIT_ID,
          action: 'Click Run', expected: 'The dossier renders the filtered grid', fixture_name: null,
        },
      ],
      dependencies: [],
      expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 0, checks: 4 },
      content_hash: 'test-hash',
    }
  }

  it('renders an acceptance check as `<check_id>` action → expected — never "undefined = undefined"', () => {
    const manifest = acceptanceManifest()
    const unit = manifest.execution_units[0]
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('- [ ] `acc-1` Click Run → The dossier renders the filtered grid')
    expect(text).not.toContain('undefined')
  })

  it('appends the fixture suffix on an acceptance check exactly like an iteration check', () => {
    const manifest = acceptanceManifest()
    const unit = manifest.execution_units[0]
    const text = renderUnitScaffold(unit, manifest)
    expect(text).toContain('- [ ] `acc-2` Select "Books" from the category prompt → The grid filters to Books rows only (fixture: QA-Prompted-Dossier)')
  })

  it('renders the coexisting null-dimension parity-canary ITERATION check byte-stable — literally "null = null", never reformatted as an acceptance line', () => {
    const manifest = acceptanceManifest()
    const secondaryUnit = manifest.execution_units[1]
    const text = renderUnitScaffold(secondaryUnit, manifest)
    expect(text).toContain('- [ ] `iter-null` null = null')
  })

  it('renders BOTH the iteration parity canary and an acceptance check on the same (secondary) unit, each in its own kind\'s format', () => {
    const manifest = acceptanceManifest()
    const secondaryUnit = manifest.execution_units[1]
    const text = renderUnitScaffold(secondaryUnit, manifest)
    expect(text).toContain('- [ ] `iter-null` null = null')
    expect(text).toContain('- [ ] `acc-3` Click Run → The dossier renders the filtered grid')
  })

  it('round-trips through the fragment grammar exactly like an iteration-only unit', () => {
    const manifest = acceptanceManifest()
    for (const u of manifest.execution_units) {
      const text = renderUnitScaffold(u, manifest)
      expect(validateUnitBlock(text, u.id)).toBe(true)
    }
  })

  it('a legacy (schema-1) iteration check with NO check_kind field at all still renders the dimension/value line, unchanged', () => {
    const manifest = {
      source_scenarios: [{ id: 'scenario-04', title: 'Metric data type formatting', priority: 'P1' }],
      execution_units: [{ id: 'scenario-04--Library-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }],
      checks: [{ check_id: 'chk-legacy', unit_id: 'scenario-04--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' }],
      dependencies: [], expected_counts: {}, content_hash: 'h',
    }
    const text = renderUnitScaffold(manifest.execution_units[0], manifest)
    expect(text).toContain('- [ ] `chk-legacy` metric-data-type = Date (fixture: QA-MetricType-Report)')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// S2.5 characterization pin — clone alias reaches a single **Fixture:** line
// after S2.2 binding rewrite. Renderer is unchanged; this pins R3's fragment
// consequence on the clone-applied bcin9446 freeze.
// ─────────────────────────────────────────────────────────────────────────────
const BCIN9446_FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const CLONE_ALIAS_X36 = 'RPT_NormalObjectPrompt__x36'
const SHARED_ALIAS_NORMAL = 'RPT_NormalObjectPrompt'

function readBcin9446Fixture(name) {
  return JSON.parse(readFileSync(new URL(name, BCIN9446_FIXTURE_DIR), 'utf8'))
}

function cloneAppliedFreeze() {
  const scenarios = readBcin9446Fixture('scenarios.json')
  const aggregate = readBcin9446Fixture('objects_aggregate.json')
  const { aggregate: applied } = applyExclusiveClones({
    aggregate,
    scenarios,
    buildCreationSteps: () => 'stub',
  })
  return buildManifest({ parsedPlan: { scenarios }, objectsToCreate: applied })
}

function findBrowserUnit(manifest, { scenarioId, mode }) {
  const expectedId = `${scenarioId}--Library-Report--${mode}`
  return manifest.execution_units.find((unit) => unit.id === expectedId)
    ?? manifest.execution_units.find((unit) => (
      unit.source_scenario_id === scenarioId && unit.mode === mode && unit.kind === 'browser'
    ))
}

function fixtureLinesOf(text) {
  return text.split('\n').filter((line) => line.startsWith('**Fixture:**'))
}

function unitHasTruthyFixture({ unit, checks }) {
  return (checks || []).some((check) => check.unit_id === unit.id && check.fixture_name)
}

describe('renderUnitScaffold — exclusive clone fixture line (S2.5)', () => {
  it('pins the exclusive clone alias on a single Fixture line for both units of a mutating scenario (characterization pin)', () => {
    const after = cloneAppliedFreeze()
    if (after.execution_units.length === 162) expect(after.execution_units).toHaveLength(162)

    const authoring = findBrowserUnit(after, { scenarioId: 'scenario-36', mode: 'authoring' })
    const consumption = findBrowserUnit(after, { scenarioId: 'scenario-36', mode: 'consumption' })
    const reader = findBrowserUnit(after, { scenarioId: 'scenario-02', mode: 'consumption' })
    expect(authoring).toBeTruthy()
    expect(consumption).toBeTruthy()
    expect(reader).toBeTruthy()

    const authoringText = renderUnitScaffold(authoring, after)
    const consumptionText = renderUnitScaffold(consumption, after)
    const readerText = renderUnitScaffold(reader, after)
    const cloneLine = `**Fixture:** ${CLONE_ALIAS_X36}`
    expect(authoringText.match(/^\*\*Fixture:\*\* RPT_NormalObjectPrompt__x36$/mg)).toHaveLength(1)
    expect(fixtureLinesOf(authoringText)).toEqual([cloneLine])
    expect(consumptionText.match(/^\*\*Fixture:\*\* RPT_NormalObjectPrompt__x36$/mg)).toHaveLength(1)
    expect(fixtureLinesOf(consumptionText)).toEqual([cloneLine])
    expect(fixtureLinesOf(readerText)).toEqual([`**Fixture:** ${SHARED_ALIAS_NORMAL}`])

    const readerAuthoring = findBrowserUnit(after, { scenarioId: 'scenario-02', mode: 'authoring' })
    if (readerAuthoring && unitHasTruthyFixture({ unit: readerAuthoring, checks: after.checks })) {
      expect(fixtureLinesOf(renderUnitScaffold(readerAuthoring, after)))
        .toEqual([`**Fixture:** ${SHARED_ALIAS_NORMAL}`])
    }

    for (const unit of after.execution_units) {
      const lines = fixtureLinesOf(renderUnitScaffold(unit, after))
      expect(lines).toHaveLength(1)
      if (unitHasTruthyFixture({ unit, checks: after.checks })) {
        expect(lines[0]).not.toBe('**Fixture:** (none)')
        expect(lines[0]).toMatch(/^\*\*Fixture:\*\* \S/)
        expect(lines[0]).not.toMatch(/^\*\*Fixture:\*\*\s*$/)
      } else {
        expect(lines[0]).toBe('**Fixture:** (none)')
      }
    }
  })
})

describe('authorized local Library plan access', () => {
  const planAccess = { library: { url: 'https://lab.example/Library', lanes: [1, 2, 3, 4, 5].map((laneId) => ({ laneId, user: `ai-admin-${laneId}`, password: 'synthetic-access-canary' })) } }

  it('renders exact configured access in the header and assigned unit Setup', () => {
    const manifest = baseManifest()
    const header = buildProgressHeader({ manifest, envInfo: MULTI_ENV_INFO, planAccess })
    expect(header).toContain('| 4 | https://lab.example/Library | ai-admin-4 | synthetic-access-canary | scenario-04 |')
    expect(header).not.toContain('## Environment Pool')
    const unit = manifest.execution_units[0]
    const scaffold = renderUnitScaffold(unit, manifest, { planAccess })
    expect(scaffold).toContain('Lane 4: navigate to https://lab.example/Library; sign in as ai-admin-4 using password synthetic-access-canary.')
    expect(() => validateUnitBlock(scaffold, unit.id)).not.toThrow()
  })
})
