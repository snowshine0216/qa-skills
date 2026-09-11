import { describe, expect, it } from 'vitest'
import { buildDependencyView } from '../../lib/coverage-contract/unitScheduling.mjs'
import { isUnitEligible } from '../../lib/coverage-contract/scheduler.mjs'
import { computeScratchFingerprint } from '../../lib/coverage-contract/scratchLifecycle.mjs'

const PRODUCER = 'scenario-11--Library-Report--authoring'
const CONSUMER = 'scenario-11--Library-Report--consumption'
const ENV_BUILD = { env: 'test-env', build: '11.6.0700' }
const FIXTURE = 'QA-Library-Report'

function manifestFixture(consumerOverrides = {}, checkOverrides = {}) {
  return {
    coverage_contract_version: 2,
    env_build_identity: ENV_BUILD,
    execution_units: [
      { id: PRODUCER, source_scenario_id: 'scenario-11', mode: 'authoring', kind: 'browser' },
      { id: CONSUMER, source_scenario_id: 'scenario-11', mode: 'consumption', kind: 'browser', ...consumerOverrides },
    ],
    checks: [
      { check_id: 'chk-authoring', unit_id: PRODUCER, fixture_name: FIXTURE, ...checkOverrides.producer },
      { check_id: 'chk-consumption', unit_id: CONSUMER, fixture_name: FIXTURE, ...checkOverrides.consumer },
    ],
    dependencies: [{ from: PRODUCER, to: CONSUMER, type: 'requires_artifact' }],
  }
}

function readyEvent(accountUsername) {
  return {
    kind: 'artifact_ready',
    unit_id: PRODUCER,
    scratch_fingerprint: computeScratchFingerprint({
      unitId: PRODUCER, fixtureName: FIXTURE, envBuildIdentity: ENV_BUILD, contractVersion: 2,
    }),
    producer_identity: {
      fixtureOid: FIXTURE,
      accountUsername,
      instanceStateDigest: null,
      requirement: 'retained_live_instance',
    },
  }
}

describe('buildDependencyView — consumer instance requirement', () => {
  it('stamps retained_live_instance from the consumer unit onto each dep', () => {
    const view = buildDependencyView(
      manifestFixture({ instance_requirement: 'retained_live_instance', producer_account_username: 'ai-admin-2' }),
      CONSUMER,
    )
    expect(view.dependencies[0].requirement).toBe('retained_live_instance')
    expect(view.dependencies[0].accountUsername).toBe('ai-admin-2')
  })

  it('infers retained_live_instance from consumer checks with instance_state view_filter', () => {
    const view = buildDependencyView(
      manifestFixture({}, { consumer: { instance_state: 'view_filter' } }),
      CONSUMER,
    )
    expect(view.dependencies[0].requirement).toBe('retained_live_instance')
  })

  it('defaults a plain consumption unit with no live signals to saved_object', () => {
    const view = buildDependencyView(manifestFixture(), CONSUMER)
    expect(view.dependencies[0].requirement).toBe('saved_object')
    expect(view.dependencies[0].accountUsername).toBeUndefined()
  })

  it('does not mutate the manifest', () => {
    const manifest = manifestFixture({ instance_requirement: 'retained_live_instance' })
    const copy = JSON.parse(JSON.stringify(manifest))
    buildDependencyView(manifest, CONSUMER)
    expect(manifest).toEqual(copy)
  })
})

describe('isUnitEligible via buildDependencyView — wrong-account retained live', () => {
  it('rejects a matching-fingerprint artifact_ready from a different account without a hand-built dep.requirement', () => {
    const view = buildDependencyView(
      manifestFixture({
        instance_requirement: 'retained_live_instance',
        producer_account_username: 'ai-admin-2',
      }),
      CONSUMER,
    )
    expect(view.dependencies[0].requirement).toBe('retained_live_instance')
    expect(isUnitEligible(view, new Map(), [readyEvent('ai-admin-5')])).toBe(false)
  })

  it('accepts the same-account retained live artifact', () => {
    const view = buildDependencyView(
      manifestFixture({
        instance_requirement: 'retained_live_instance',
        producer_account_username: 'ai-admin-5',
      }),
      CONSUMER,
    )
    expect(isUnitEligible(view, new Map(), [readyEvent('ai-admin-5')])).toBe(true)
  })
})
