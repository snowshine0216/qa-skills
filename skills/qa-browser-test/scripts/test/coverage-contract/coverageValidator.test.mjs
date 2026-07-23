import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProjection } from '../../lib/coverage-contract/coverageValidator.mjs'
import { resolveManifestSchemaVersion } from '../../lib/coverage-contract/manifestSchemaVersion.mjs'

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

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 (fix A3 part 3) — schema-2 tagged check union: a zero-iteration source
// scenario's browser units carry ACCEPTANCE checks (check_kind: 'acceptance',
// action/expected, no dimension/value) alongside — on the SECONDARY unit only —
// the pre-existing null-dimension parity-canary ITERATION check
// (buildSecondaryCandidates' member fallback). validateProjection's own
// check_id-addressed membership logic (missing_check/invented_check/
// duplicate_check) never inspected dimension/value directly, so it already
// treats every check_kind uniformly here — these tests pin that down as an
// explicit, permanent guarantee (not an accident of the current shape).
// ─────────────────────────────────────────────────────────────────────────────
describe('validateProjection — schema-2 acceptance checks (Task 8)', () => {
  const MASTER_UNIT = 'scenario-05--Library-Report--authoring'
  const SECONDARY_UNIT = 'scenario-05--Library-Report--consumption'

  function acceptanceManifest(overrides = {}) {
    return {
      manifest_schema_version: 2,
      coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-05', title: 'Prompted dossier import', priority: 'P1' }],
      execution_units: [
        { id: MASTER_UNIT, source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
        { id: SECONDARY_UNIT, source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      ],
      checks: [
        {
          check_id: 'acc-master-1', check_kind: 'acceptance', source_scenario_id: 'scenario-05', unit_id: MASTER_UNIT,
          action: 'Click Run', expected: 'The dossier renders the filtered grid', fixture_name: null,
          coverage_depth: 'master', status_kind: 'required',
        },
        {
          check_id: 'acc-secondary-1', check_kind: 'acceptance', source_scenario_id: 'scenario-05', unit_id: SECONDARY_UNIT,
          action: 'Click Run', expected: 'The dossier renders the filtered grid', fixture_name: null,
          coverage_depth: 'secondary', status_kind: 'required',
        },
        // Pre-existing (frozen buildManifestBody) null-dimension parity canary — coexists
        // on the SECONDARY unit only (buildMasterChecks never emits one for a zero-member
        // master; buildSecondaryCandidates always does, member falling back to null/null).
        {
          check_id: 'iter-null-canary', check_kind: 'iteration', source_scenario_id: 'scenario-05', unit_id: SECONDARY_UNIT,
          dimension: null, value: null, fixture_name: null, coverage_depth: 'secondary', status_kind: 'canary',
        },
      ],
      dependencies: [
        { from: MASTER_UNIT, to: SECONDARY_UNIT, type: 'requires_artifact' },
      ],
      expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 0, master_units: 1, secondary_units: 1, checks: 3, acceptance_checks: 2 },
      content_hash: 'deadbeef',
      ...overrides,
    }
  }

  function exactMatchAcceptanceProjection() {
    return {
      scenarios: [
        {
          id: MASTER_UNIT, title: 'Prompted dossier import (Library-Report/authoring)', status: 'pending', coverage_depth: 'master',
          fixture: '(none)', depends_on: '(none)', uses: [], setup_steps: [{ action: 'Navigate to the fixture', done: false }],
          checks: [{ check_id: 'acc-master-1', status: 'pending', done: false }], expected: '', notes: '',
        },
        {
          id: SECONDARY_UNIT, title: 'Prompted dossier import (Library-Report/consumption)', status: 'pending', coverage_depth: 'secondary',
          fixture: '(none)', depends_on: `${MASTER_UNIT} (requires_artifact)`, uses: [], setup_steps: [{ action: 'Open the fixture', done: false }],
          checks: [
            { check_id: 'acc-secondary-1', status: 'pending', done: false },
            { check_id: 'iter-null-canary', status: 'pending', done: false },
          ],
          expected: '', notes: '',
        },
      ],
      status_summary: { total: 2, completed: 0, failed: 0, blocked: 0, skipped: 0, pending: 2 },
    }
  }

  const ACCEPTANCE_SOURCE_PLAN = {
    title: 'QA Plan',
    scenarios: [
      {
        id: 'scenario-05',
        title: 'Prompted dossier import',
        steps: [{ action: 'Click Run', expected: 'The dossier renders the filtered grid' }],
        iterates: [],
      },
    ],
  }

  it('returns ok:true for an exact-match projection whose master unit carries ONLY an acceptance check (no iteration checks at all)', () => {
    const result = validateProjection(acceptanceManifest(), exactMatchAcceptanceProjection(), ACCEPTANCE_SOURCE_PLAN)
    expect(result).toEqual({ ok: true, violations: [] })
  })

  it('flags a dropped acceptance check on the MASTER unit as missing_check — the same violation kind iteration checks use', () => {
    const projection = exactMatchAcceptanceProjection()
    projection.scenarios[0].checks = []
    const result = validateProjection(acceptanceManifest(), projection, ACCEPTANCE_SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'missing_check',
      detail: { unit_id: MASTER_UNIT, check_id: 'acc-master-1' },
    })
  })

  it('flags an invented acceptance check_id as projection_parity (invented_check)', () => {
    const projection = exactMatchAcceptanceProjection()
    projection.scenarios[0].checks.push({ check_id: 'acc-invented', status: 'pending', done: false })
    const result = validateProjection(acceptanceManifest(), projection, ACCEPTANCE_SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'projection_parity',
      detail: { reason: 'invented_check', unit_id: MASTER_UNIT, check_id: 'acc-invented' },
    })
  })

  it('flags an acceptance check_id duplicated across the whole document as projection_parity (duplicate_check)', () => {
    const projection = exactMatchAcceptanceProjection()
    // 'acc-master-1' already appears once on the master unit (processed first); repeating
    // it on the secondary unit is the SECOND occurrence — duplicate_check reports the
    // unit where the repeat was found, not the unit that declared it first.
    projection.scenarios[1].checks.push({ check_id: 'acc-master-1', status: 'pending', done: false })
    const result = validateProjection(acceptanceManifest(), projection, ACCEPTANCE_SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'projection_parity',
      detail: { reason: 'duplicate_check', unit_id: SECONDARY_UNIT, check_id: 'acc-master-1' },
    })
  })

  it('the coexisting null-dimension parity-canary iteration check on the secondary unit validates exactly like before — dropping it is its own missing_check', () => {
    const projection = exactMatchAcceptanceProjection()
    projection.scenarios[1].checks = projection.scenarios[1].checks.filter((c) => c.check_id !== 'iter-null-canary')
    const result = validateProjection(acceptanceManifest(), projection, ACCEPTANCE_SOURCE_PLAN)
    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual({
      kind: 'missing_check',
      detail: { unit_id: SECONDARY_UNIT, check_id: 'iter-null-canary' },
    })
  })

  // Schema-1/legacy: a legacy manifest (resolveManifestSchemaVersion -> 1) never carries
  // check_kind/acceptance checks at all (buildManifestLegacy never calls
  // buildAcceptanceChecks) — validateProjection has no schema-version branch, so its
  // behavior for a legacy manifest is untouched by this suite's acceptance-check
  // assertions above; pinned here via the SAME base fixture/tests already in this file.
  it('a legacy (schema-1) manifest — no manifest_schema_version, no check_kind anywhere — validates exactly as before this task', () => {
    expect(resolveManifestSchemaVersion(baseManifest())).toBe(1)
    const result = validateProjection(baseManifest(), exactMatchProjection(), SOURCE_PLAN)
    expect(result).toEqual({ ok: true, violations: [] })
  })
})
