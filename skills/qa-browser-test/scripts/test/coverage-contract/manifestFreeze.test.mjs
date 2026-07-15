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
