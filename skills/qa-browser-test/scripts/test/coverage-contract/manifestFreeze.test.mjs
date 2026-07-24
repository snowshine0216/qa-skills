import { describe, it, expect } from 'vitest'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import {
  freezeManifest, carryForwardResults,
  MANIFEST_UNIT_ID_INVALID, MANIFEST_UNIT_ID_DUPLICATE,
} from '../../lib/coverage-contract/manifestFreeze.mjs'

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

// ── Final-review findings 1 & 4 — freeze is the last moment before a manifest ─
// becomes the run's immutable unit-identity authority, so it is where unit-id
// integrity has to hold. Two invariants, both previously unenforced:
//   1. every emitted id satisfies isV2UnitId — otherwise the id sails past every
//      V2_MANIFEST_REQUIRED guard, which reads the v2 signal through that same
//      predicate (see executionUnitId.test.mjs / atomicUnitCommit.test.mjs);
//   2. ids are unique — a repeated `Applies to:` coordinate otherwise yields two
//      identical units, an inflated expected_counts.browser_units, and a
//      double-materialized projection.
describe('freezeManifest — execution-unit id integrity gate', () => {
  function manifestWithUnitIds(ids) {
    return {
      coverage_contract_version: 2,
      source_scenarios: [],
      execution_units: ids.map((id) => ({ id, kind: 'browser', coverage_depth: 'master' })),
      checks: [],
      content_hash: null,
    }
  }

  it('rejects an id that isV2UnitId does not recognize, naming it', () => {
    const err = (() => { try { freezeManifest(manifestWithUnitIds(['unit-1'])) } catch (e) { return e } })()
    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe(MANIFEST_UNIT_ID_INVALID)
    expect(err.message).toContain('unit-1')
  })

  it('rejects a duplicated id, naming it once', () => {
    const duplicated = 'scenario-01--Library-Report--authoring'
    const err = (() => { try { freezeManifest(manifestWithUnitIds([duplicated, duplicated])) } catch (e) { return e } })()
    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe(MANIFEST_UNIT_ID_DUPLICATE)
    expect(err.message.match(new RegExp(duplicated, 'g'))).toHaveLength(1)
  })

  it('rejects a manifest built from a plan whose "Applies to:" repeats one coordinate', () => {
    const duplicatedCoordinate = {
      scenarios: [{
        id: 'scenario-01', title: 'Repeated coordinate', priority: 'P1', iterates: [],
        matrix: [
          { surface: 'Library-Report', mode: 'authoring' },
          { surface: 'Library-Report', mode: 'authoring' },
        ],
      }],
    }
    expect(() => freezeManifest(buildManifest({
      parsedPlan: duplicatedCoordinate, objectsToCreate: {}, envBuildIdentity: null, policy: {}, contractVersion: 2,
    }))).toThrow(/MANIFEST_UNIT_ID_DUPLICATE/)
  })

  it('accepts a unit id with an empty mode segment — the lenient "Applies to:" grammar emits those', () => {
    expect(() => freezeManifest(manifestWithUnitIds(['scenario-01--Library-Report--']))).not.toThrow()
  })

  it('accepts an unsupported (non-browser) unit alongside browser units', () => {
    const manifest = manifestWithUnitIds(['scenario-01--Library-Report--authoring', 'scenario-01--Mobile--authoring'])
    manifest.execution_units[1] = { ...manifest.execution_units[1], kind: 'unsupported', coverage_depth: null }
    expect(() => freezeManifest(manifest)).not.toThrow()
  })

  it('accepts a manifest with no execution_units at all (empty plan)', () => {
    expect(() => freezeManifest({ coverage_contract_version: 2, checks: [] })).not.toThrow()
  })

  it('accepts v3 campaign-keyed units without imposing the v2 id grammar', () => {
    const manifest = {
      coverage_contract_version: 3,
      execution_units: [
        { unit_id: 'campaign_00000001:master', campaign_id: 'campaign_00000001', role: 'master' },
        { unit_id: 'campaign_00000002:master', campaign_id: 'campaign_00000002', role: 'master' },
      ],
      checks: [],
      content_hash: null,
    }
    expect(freezeManifest(manifest).content_hash).toMatch(/^[0-9a-f]{64}$/)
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
