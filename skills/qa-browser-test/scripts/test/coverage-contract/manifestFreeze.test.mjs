import { describe, it, expect } from 'vitest'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest, carryForwardResults } from '../../lib/coverage-contract/manifestFreeze.mjs'

const PARSED_PLAN = {
  scenarios: [
    {
      id: 'scenario-01',
      title: 'Metric data type formatting',
      priority: 'P1',
      matrix: [
        { surface: 'Library-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
      ],
      iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }],
    },
  ],
}

const OBJECTS_TO_CREATE = {
  standalone_files: [],
  strategy_objects: [
    { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  ],
}

function build() {
  return buildManifest({
    parsedPlan: PARSED_PLAN, objectsToCreate: OBJECTS_TO_CREATE,
    envBuildIdentity: { env: 'test-env', build: '11.6.0700' }, policy: {}, contractVersion: 2,
  })
}

describe('freezeManifest', () => {
  it('adds a 64-char hex content_hash', () => {
    const frozen = freezeManifest(build())
    expect(frozen.content_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is deterministic — same input produces the same content_hash', () => {
    const hashA = freezeManifest(build()).content_hash
    const hashB = freezeManifest(build()).content_hash
    expect(hashA).toBe(hashB)
  })

  it('changes when manifest content changes', () => {
    const original = freezeManifest(build()).content_hash
    const changedPlan = JSON.parse(JSON.stringify(PARSED_PLAN))
    changedPlan.scenarios[0].iterates[0].values.push('Char')
    const changed = freezeManifest(buildManifest({
      parsedPlan: changedPlan, objectsToCreate: OBJECTS_TO_CREATE,
      envBuildIdentity: { env: 'test-env', build: '11.6.0700' }, policy: {}, contractVersion: 2,
    })).content_hash
    expect(changed).not.toBe(original)
  })

  it('preserves every other manifest field unchanged', () => {
    const manifest = build()
    const frozen = freezeManifest(manifest)
    const { content_hash: _frozenHash, ...frozenRest } = frozen
    const { content_hash: _manifestHash, ...manifestRest } = manifest
    expect(frozenRest).toEqual(manifestRest)
  })

  it('does not mutate its input', () => {
    const manifest = build()
    const copy = JSON.parse(JSON.stringify(manifest))
    freezeManifest(manifest)
    expect(manifest).toEqual(copy)
  })
})

describe('carryForwardResults', () => {
  it('keeps a prior result whose check/fixture/env-build/contract fingerprint matches exactly', () => {
    const frozen = freezeManifest(build())
    const check = frozen.checks[0]
    const priorResults = [{
      check_id: check.check_id,
      fixture_name: check.fixture_name,
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual(priorResults)
  })

  it('drops a prior result whose fixture fingerprint differs', () => {
    const frozen = freezeManifest(build())
    const check = frozen.checks[0]
    const priorResults = [{
      check_id: check.check_id,
      fixture_name: 'SomeOtherFixture',
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual([])
  })

  it('drops a prior result whose env/build identity differs', () => {
    const frozen = freezeManifest(build())
    const check = frozen.checks[0]
    const priorResults = [{
      check_id: check.check_id,
      fixture_name: check.fixture_name,
      env_build_identity: { env: 'different-env', build: '11.6.0700' },
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual([])
  })

  it('drops a prior result whose contract version differs', () => {
    const frozen = freezeManifest(build())
    const check = frozen.checks[0]
    const priorResults = [{
      check_id: check.check_id,
      fixture_name: check.fixture_name,
      env_build_identity: frozen.env_build_identity,
      contract_version: 1,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual([])
  })

  it('drops a prior result whose check_id no longer exists in the new manifest', () => {
    const frozen = freezeManifest(build())
    const priorResults = [{
      check_id: 'stale-check-id-not-in-manifest',
      fixture_name: 'QA-MetricType-Report',
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual([])
  })

  it('handles an empty priorResults array', () => {
    const frozen = freezeManifest(build())
    expect(carryForwardResults(frozen, [])).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 (fix A3 part 3) — carryForwardResults/canCarryForwardCheck are already
// check_id-addressed and fingerprint-only (check_id, fixture_name,
// env_build_identity, contract_version) — they never inspect dimension/value, so
// an ACCEPTANCE check_result carries forward on an unchanged manifest exactly like
// an ITERATION one. buildAcceptanceCheckId (checkId.mjs) content-addresses the
// check_id over the unit + action + expected text — an action/expected text edit
// therefore produces a DIFFERENT check_id, which the OLD check_id can never match
// in the NEW manifest's checksById lookup, so it is dropped (must replay) with no
// extra logic required here. This suite pins that analysis down as an explicit,
// permanent guarantee.
// ─────────────────────────────────────────────────────────────────────────────
describe('carryForwardResults — acceptance checks (Task 8)', () => {
  const ZERO_ITERATION_SCENARIO = {
    id: 'scenario-05',
    title: 'Prompted dossier import',
    priority: 'P1',
    matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
    iterates: [],
    steps: [{ action: 'Click Run', expected: 'The dossier renders the filtered grid' }],
  }

  function buildAcceptanceManifest(overrides = {}) {
    return buildManifest({
      parsedPlan: { scenarios: [ZERO_ITERATION_SCENARIO] },
      objectsToCreate: {},
      envBuildIdentity: { env: 'test-env', build: '11.6.0700' },
      policy: {},
      contractVersion: 2,
      ...overrides,
    })
  }

  it('keeps a prior acceptance check_result whose check_id/fixture/env-build/contract fingerprint matches exactly', () => {
    const frozen = freezeManifest(buildAcceptanceManifest())
    const acceptanceCheck = frozen.checks.find((c) => c.check_kind === 'acceptance')
    expect(acceptanceCheck).toBeDefined()
    const priorResults = [{
      check_id: acceptanceCheck.check_id,
      fixture_name: acceptanceCheck.fixture_name,
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual(priorResults)
  })

  it('drops a prior acceptance check_result once its action/expected TEXT changes — a new content-addressed check_id never matches the old one', () => {
    const frozen = freezeManifest(buildAcceptanceManifest())
    const acceptanceCheck = frozen.checks.find((c) => c.check_kind === 'acceptance')
    const priorResults = [{
      check_id: acceptanceCheck.check_id,
      fixture_name: acceptanceCheck.fixture_name,
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]

    const rewordedScenario = { ...ZERO_ITERATION_SCENARIO, steps: [{ action: 'Click Run', expected: 'The dossier renders the FULLY filtered grid' }] }
    const regenFrozen = freezeManifest(buildAcceptanceManifest({ parsedPlan: { scenarios: [rewordedScenario] } }))
    const regenAcceptanceCheck = regenFrozen.checks.find((c) => c.check_kind === 'acceptance')
    expect(regenAcceptanceCheck.check_id).not.toBe(acceptanceCheck.check_id)

    expect(carryForwardResults(regenFrozen, priorResults)).toEqual([])
  })

  it('drops a prior acceptance check_result whose fixture fingerprint differs, same as an iteration check', () => {
    const frozen = freezeManifest(buildAcceptanceManifest())
    const acceptanceCheck = frozen.checks.find((c) => c.check_kind === 'acceptance')
    const priorResults = [{
      check_id: acceptanceCheck.check_id,
      fixture_name: 'SomeOtherFixture',
      env_build_identity: frozen.env_build_identity,
      contract_version: frozen.coverage_contract_version,
      status: 'pass',
    }]
    expect(carryForwardResults(frozen, priorResults)).toEqual([])
  })
})
