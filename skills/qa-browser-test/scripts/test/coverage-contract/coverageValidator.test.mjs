import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProjection } from '../../lib/coverage-contract/coverageValidator.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const COVERAGE_VALIDATOR_PATH = join(HERE, '..', '..', 'lib', 'coverage-contract', 'coverageValidator.mjs')

// Minimal, realistic v2 manifest: two browser units (authoring + consumption) sharing
// one fixture, one typed dependency edge between them, one unsupported unit (never
// projected as a Markdown section — ADR 0024 decision 11 / testPlanBuilder.mjs).
function baseManifest(overrides = {}) {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }],
    execution_units: [
      { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'scenario-01--Library-Report--consumption', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'scenario-01--Workstation-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Workstation-Report', mode: 'authoring', kind: 'unsupported', coverage_depth: null },
    ],
    checks: [
      { check_id: 'chk-auth-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'chk-cons-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'secondary', status_kind: 'canary' },
    ],
    dependencies: [
      { from: 'scenario-01--Library-Report--authoring', to: 'scenario-01--Library-Report--consumption', type: 'requires_artifact' },
    ],
    expected_counts: {
      source_scenarios: 1, browser_units: 2, unsupported_units: 1, master_units: 1, secondary_units: 1, checks: 2,
    },
    content_hash: 'deadbeef',
    ...overrides,
  }
}

// Exact-match v2 projection for baseManifest() — mirrors what testPlanBuilder.mjs's
// formatUnitSection/formatFixtureLine/formatDependsOnLine would render, then what
// parseTestProgress's v2 branch would parse back out.
function exactMatchProjection() {
  return {
    scenarios: [
      {
        id: 'scenario-01--Library-Report--authoring',
        title: 'Metric data type formatting (Library-Report/authoring)',
        status: 'pending',
        coverage_depth: 'master',
        fixture: 'QA-MetricType-Report',
        depends_on: '(none)',
        uses: [],
        setup_steps: [{ action: 'Navigate to the fixture', done: false }],
        checks: [{ check_id: 'chk-auth-date', status: 'pending', done: false }],
        expected: '',
        notes: '',
      },
      {
        id: 'scenario-01--Library-Report--consumption',
        title: 'Metric data type formatting (Library-Report/consumption)',
        status: 'pending',
        coverage_depth: 'secondary',
        fixture: 'QA-MetricType-Report',
        depends_on: 'scenario-01--Library-Report--authoring (requires_artifact)',
        uses: [],
        setup_steps: [{ action: 'Open the fixture', done: false }],
        checks: [{ check_id: 'chk-cons-date', status: 'pending', done: false }],
        expected: '',
        notes: '',
      },
    ],
    status_summary: { total: 2, completed: 0, failed: 0, blocked: 0, skipped: 0, pending: 2 },
  }
}

const SOURCE_PLAN = {
  title: 'QA Plan',
  scenarios: [
    {
      id: 'scenario-01',
      title: 'Metric data type formatting',
      steps: [{ action: 'Change the metric data type to Date', expected: 'The value renders as a date' }],
      iterates: [{ dimension: 'metric-data-type', values: ['Date'] }],
    },
  ],
}

describe('validateProjection', () => {
  it('returns ok:true with no violations for an exact-match projection', () => {
    const result = validateProjection(baseManifest(), exactMatchProjection(), SOURCE_PLAN)
    expect(result).toEqual({ ok: true, violations: [] })
  })

  it('flags a missing manifest check_id as missing_check', () => {
    const projection = exactMatchProjection()
    projection.scenarios[1].checks = [] // drop chk-cons-date
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'missing_check',
      detail: { unit_id: 'scenario-01--Library-Report--consumption', check_id: 'chk-cons-date' },
    })
  })

  it('flags a wrong fixture name as wrong_fixture', () => {
    const projection = exactMatchProjection()
    projection.scenarios[0].fixture = 'Some-Other-Report'
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'wrong_fixture',
      detail: { unit_id: 'scenario-01--Library-Report--authoring', expected: 'QA-MetricType-Report', actual: 'Some-Other-Report' },
    })
  })

  it('flags an entirely missing unit section as missing_unit', () => {
    const projection = exactMatchProjection()
    projection.scenarios = [projection.scenarios[0]]
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'missing_unit',
      detail: { unit_id: 'scenario-01--Library-Report--consumption' },
    })
  })

  it('flags a wrong or dropped "Depends on" line as bad_dependency', () => {
    const projection = exactMatchProjection()
    projection.scenarios[1].depends_on = '(none)'
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'bad_dependency',
      detail: {
        unit_id: 'scenario-01--Library-Report--consumption',
        expected: 'scenario-01--Library-Report--authoring (requires_artifact)',
        actual: '(none)',
      },
    })
  })

  it('flags a unit/check count mismatch against expected_counts as count_mismatch', () => {
    const manifest = baseManifest({ expected_counts: { source_scenarios: 1, browser_units: 3, unsupported_units: 1, master_units: 1, secondary_units: 1, checks: 2 } })
    const result = validateProjection(manifest, exactMatchProjection(), SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'count_mismatch',
      detail: { of: 'browser_units', expected: 3, actual: 2 },
    })
  })

  it('flags a source scenario with no declared oracle as unresolved_oracle', () => {
    const sourcePlan = { title: 'QA Plan', scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', steps: [{ action: 'Change the metric data type to Date', expected: '' }], iterates: [] }] }
    const result = validateProjection(baseManifest(), exactMatchProjection(), sourcePlan)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'unresolved_oracle',
      detail: { source_scenario_id: 'scenario-01' },
    })
  })

  it('flags an invented check_id not present in the manifest as projection_parity', () => {
    const projection = exactMatchProjection()
    projection.scenarios[0].checks.push({ check_id: 'chk-invented', status: 'pending', done: false })
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'projection_parity',
      detail: { reason: 'invented_check', unit_id: 'scenario-01--Library-Report--authoring', check_id: 'chk-invented' },
    })
  })

  // Task 15 (Increment 3, "Route structural gate failures by ownership"): this
  // is the ONE violation kind gateRouter.test.mjs's shard-defect fixtures depend
  // on being genuinely reachable on a store that otherwise already passed
  // progressStore.mjs's validateCanonicalProgress — each unit's Checks section is
  // compared to its OWN manifest-owned rendering independently there, so a
  // check_id duplicated ACROSS units (or twice within the SAME unit's own check
  // list, as here) never trips that per-unit comparison; only this validator's
  // whole-document `seenCheckIds` pass catches it.
  it('flags a check_id that appears twice in the manifest for the same unit as projection_parity (duplicate_check)', () => {
    const manifest = baseManifest({
      checks: [
        { check_id: 'chk-auth-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
        { check_id: 'chk-auth-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
        { check_id: 'chk-cons-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'secondary', status_kind: 'canary' },
      ],
      expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 1, master_units: 1, secondary_units: 1, checks: 3 },
    })
    const projection = exactMatchProjection()
    projection.scenarios[0].checks = [
      { check_id: 'chk-auth-date', status: 'pending', done: false },
      { check_id: 'chk-auth-date', status: 'pending', done: false },
    ]
    const result = validateProjection(manifest, projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'projection_parity',
      detail: { reason: 'duplicate_check', unit_id: 'scenario-01--Library-Report--authoring', check_id: 'chk-auth-date' },
    })
  })

  it('flags an invented unit section not present in the manifest as projection_parity', () => {
    const projection = exactMatchProjection()
    projection.scenarios.push({
      id: 'scenario-01--Library-Report--invented-mode',
      title: 'Invented', status: 'pending', coverage_depth: 'secondary', fixture: '(none)', depends_on: '(none)',
      uses: [], setup_steps: [], checks: [], expected: '', notes: '',
    })
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'projection_parity',
      detail: { reason: 'invented_unit', unit_id: 'scenario-01--Library-Report--invented-mode' },
    })
  })

  it('is exhaustive: a projection with several independent violations reports all of them, not just the first', () => {
    const projection = exactMatchProjection()
    projection.scenarios[0].fixture = 'Wrong-Fixture'
    // Dropping the check also drops the total check count below expected_counts.checks
    // — both the direct (missing_check) and the derived (count_mismatch) violation
    // must be reported; exhaustiveness means neither one masks the other.
    projection.scenarios[1].checks = []
    const result = validateProjection(baseManifest(), projection, SOURCE_PLAN)
    expect(result.ok).toBe(false)
    const kinds = result.violations.map((v) => v.kind).sort()
    expect(kinds).toEqual(['count_mismatch', 'missing_check', 'wrong_fixture'].sort())
  })

  it('never mutates its inputs', () => {
    const manifest = baseManifest()
    const projection = exactMatchProjection()
    const manifestBefore = JSON.parse(JSON.stringify(manifest))
    const projectionBefore = JSON.parse(JSON.stringify(projection))
    validateProjection(manifest, projection, SOURCE_PLAN)
    expect(manifest).toEqual(manifestBefore)
    expect(projection).toEqual(projectionBefore)
  })

  // Task 15 (Increment 3): "coverage-contract/coverageValidator.mjs: the existing
  // whole-plan structural gate — validateProjection — independently renders
  // expectations; MUST remain independent and assembly-agnostic (do NOT make it
  // import the scaffold renderer or the layout)." Task 15's gate router
  // (gateRouter.mjs) reuses progressScaffold.mjs/progressLayout.mjs's own
  // primitives for ITS shard-ownership lookup and rewrite-request building —
  // coverageValidator.mjs itself must never gain either import, so a future edit
  // can never make the renderer and the validator silently share (and therefore
  // possibly both carry) the same bug.
  it('stays independent of the scaffold renderer and the shard layout — never imports progressScaffold.mjs or progressLayout.mjs', () => {
    const source = readFileSync(COVERAGE_VALIDATOR_PATH, 'utf8')
    expect(source).not.toMatch(/from\s+['"][^'"]*progressScaffold\.mjs['"]/)
    expect(source).not.toMatch(/from\s+['"][^'"]*progressLayout\.mjs['"]/)
  })
})
