import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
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
