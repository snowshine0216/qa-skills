import { describe, it, expect } from 'vitest'
import {
  SCENARIO_RESULT_STATUSES,
  isValidScenarioStatus,
  resolveScenarioStatus,
  normalizeScenarioResultStatus,
} from '../../lib/scenario-execution/scenarioStatus.mjs'

const recoveredSubscriptionResult = () => ({
  scenario_id: 'campaign_fcaab110:master',
  status: 'blocked',
  steps_total: 1,
  steps_pass: 0,
  started_at: '2026-08-02T12:38:00.000Z',
  completed_at: '2026-08-02T12:39:07.000Z',
  subscription_navigation: {
    contract_version: 1,
    surface: 'Library-SubscriptionList',
    scope: 'navigation-only',
    recovery_attempts: 1,
    observations: [
      { phase: 'before', status: 'blocked', oracle: 'sidebar_hidden', screenshot: 'scenarios/campaign_fcaab110:master/screenshots/001-subscription-list.png' },
      { phase: 'action', status: 'attempted', oracle: 'sidebar_retry', screenshot: 'scenarios/campaign_fcaab110:master/screenshots/002-subscription-entry-hidden.png' },
      {
        phase: 'final', status: 'pass', oracle: 'no_subscriptions',
        authentication_error_visible: false, environment_error_visible: false,
        screenshot: 'scenarios/campaign_fcaab110:master/screenshots/003-subscription-list-recovered.png',
      },
    ],
  },
  errors: [{ code: 'UI_CONTROL_ABSENT', detail: 'Earlier hidden sidebar diagnostic' }],
})

const authoritativeNavigationScenario = () => ({
  id: 'campaign_fcaab110:master',
  subscription_navigation_contract_version: 1,
  v3: { surface: 'Library-SubscriptionList' },
  steps: [{
    action: 'Open the Library subscription list',
    expected_result: 'The subscription list renders without an authentication or environment error',
  }],
})

const legacyNavigationScenario = () => {
  const { subscription_navigation_contract_version: _ignored, ...legacy } = authoritativeNavigationScenario()
  return legacy
}

describe('scenarioStatus — legal enum', () => {
  it('exposes the pass/fail/blocked/unsupported result enum', () => {
    expect(SCENARIO_RESULT_STATUSES).toEqual(['pass', 'fail', 'blocked', 'unsupported'])
  })

  it('isValidScenarioStatus accepts only the legal enum', () => {
    expect(isValidScenarioStatus('pass')).toBe(true)
    expect(isValidScenarioStatus('fail')).toBe(true)
    expect(isValidScenarioStatus('blocked')).toBe(true)
    expect(isValidScenarioStatus('unsupported')).toBe(true)
    expect(isValidScenarioStatus('error')).toBe(false)
    expect(isValidScenarioStatus('degraded')).toBe(false)
    expect(isValidScenarioStatus(undefined)).toBe(false)
    expect(isValidScenarioStatus(null)).toBe(false)
    expect(isValidScenarioStatus('')).toBe(false)
  })

  // `deferred` is an approved TRIM — an operator decision recorded through a run.sh verb,
  // never an executor verdict. Admitting it here would let a subagent trim its own assigned
  // work, which is exactly what the pass-bias guard exists to prevent.
  it('rejects deferred — it is operator-only, not an executor result', () => {
    expect(isValidScenarioStatus('deferred')).toBe(false)
    expect(resolveScenarioStatus('deferred').status).toBe('blocked')
  })
})

describe('resolveScenarioStatus', () => {
  it('passes a legal status through unchanged with no reason', () => {
    expect(resolveScenarioStatus('pass')).toEqual({ status: 'pass', reason: null })
    expect(resolveScenarioStatus('fail')).toEqual({ status: 'fail', reason: null })
    expect(resolveScenarioStatus('blocked')).toEqual({ status: 'blocked', reason: null })
    expect(resolveScenarioStatus('unsupported')).toEqual({ status: 'unsupported', reason: null })
  })

  it('resolves a missing status to blocked with a reason (never pass)', () => {
    const r = resolveScenarioStatus(undefined)
    expect(r.status).toBe('blocked')
    expect(r.reason).toMatch(/missing/i)
    expect(resolveScenarioStatus(null).status).toBe('blocked')
    expect(resolveScenarioStatus('').status).toBe('blocked')
  })

  it('resolves an off-enum status to blocked and preserves the original value', () => {
    const r = resolveScenarioStatus('error')
    expect(r.status).toBe('blocked')
    expect(r.reason).toContain('error')
    expect(resolveScenarioStatus('pass ').status).toBe('blocked') // trailing space is off-enum
  })
})

describe('normalizeScenarioResultStatus — final subscription navigation evidence is authoritative', () => {
  it('promotes the prior BCIN-8194 hidden-then-recovered sequence to pass without dropping diagnostics', () => {
    const result = recoveredSubscriptionResult()
    const normalized = normalizeScenarioResultStatus(result, authoritativeNavigationScenario(), { evidenceVerified: true })

    expect(normalized.status).toBe('pass')
    expect(normalized.subscription_navigation.observations).toEqual(result.subscription_navigation.observations)
    expect(normalized.errors).toEqual(result.errors)
  })

  it('keeps an unrecovered final observation blocked', () => {
    const result = recoveredSubscriptionResult()
    const observations = result.subscription_navigation.observations.map((observation) => (
      observation.phase === 'final'
        ? { ...observation, status: 'blocked', oracle: 'sidebar_hidden' }
        : observation
    ))

    expect(normalizeScenarioResultStatus({
      ...result,
      subscription_navigation: { ...result.subscription_navigation, observations },
    }, authoritativeNavigationScenario(), { evidenceVerified: true }).status).toBe('blocked')
  })

  it('does not accept empty state for a fixture-specific owner-row result', () => {
    const result = recoveredSubscriptionResult()

    expect(normalizeScenarioResultStatus({
      ...result,
      subscription_navigation: { ...result.subscription_navigation, scope: 'fixture-owner-row' },
    }, authoritativeNavigationScenario(), { evidenceVerified: true }).status).toBe('blocked')
  })

  it.each([
    ['missing action screenshot', (result) => ({
      ...result,
      subscription_navigation: {
        ...result.subscription_navigation,
        observations: result.subscription_navigation.observations.filter(({ phase }) => phase !== 'action'),
      },
    })],
    ['zero timing span', (result) => ({ ...result, completed_at: result.started_at })],
  ])('keeps the result blocked when mandatory evidence has %s', (_label, mutate) => {
    expect(normalizeScenarioResultStatus(
      mutate(recoveredSubscriptionResult()), authoritativeNavigationScenario(), { evidenceVerified: true },
    ).status).toBe('blocked')
  })

  it('does not trust executor-authored surface/scope for an unrelated dispatched scenario', () => {
    const unrelated = { ...authoritativeNavigationScenario(), v3: { surface: 'Library-Dashboard' } }

    expect(normalizeScenarioResultStatus(
      recoveredSubscriptionResult(), unrelated, { evidenceVerified: true },
    ).status).toBe('blocked')
  })

  it('disqualifies the whole unit when any step has a fixture-specific owner-row oracle', () => {
    const ownerRow = {
      ...authoritativeNavigationScenario(),
      steps: [
        ...authoritativeNavigationScenario().steps,
        { action: 'Inspect the subscription grid', expected_result: 'The owner-bound SUB_A row is visible' },
      ],
    }

    expect(normalizeScenarioResultStatus(
      recoveredSubscriptionResult(), ownerRow, { evidenceVerified: true },
    ).status).toBe('blocked')
  })

  it.each([
    ['final-first observations', (result) => ({
      ...result,
      subscription_navigation: {
        ...result.subscription_navigation,
        observations: [
          result.subscription_navigation.observations[2],
          result.subscription_navigation.observations[0],
          result.subscription_navigation.observations[1],
        ],
      },
    })],
    ['duplicate action observations', (result) => ({
      ...result,
      subscription_navigation: {
        ...result.subscription_navigation,
        observations: [
          result.subscription_navigation.observations[0],
          result.subscription_navigation.observations[1],
          result.subscription_navigation.observations[1],
          result.subscription_navigation.observations[2],
        ],
      },
    })],
    ['more than one recovery', (result) => ({
      ...result,
      subscription_navigation: { ...result.subscription_navigation, recovery_attempts: 2 },
    })],
  ])('rejects %s', (_label, mutate) => {
    expect(normalizeScenarioResultStatus(
      mutate(recoveredSubscriptionResult()), authoritativeNavigationScenario(), { evidenceVerified: true },
    ).status).toBe('blocked')
  })

  it('keeps steps_pass unchanged when the final oracle recovers', () => {
    const result = recoveredSubscriptionResult()
    const normalized = normalizeScenarioResultStatus(
      result, authoritativeNavigationScenario(), { evidenceVerified: true },
    )

    expect(normalized.steps_pass).toBe(result.steps_pass)
  })

  it('keeps a complete sequence blocked when filesystem evidence was not verified', () => {
    expect(normalizeScenarioResultStatus(
      recoveredSubscriptionResult(), authoritativeNavigationScenario(), { evidenceVerified: false },
    ).status).toBe('blocked')
  })

  it.each([
    ['extension absent', (result) => {
      const { subscription_navigation: _ignored, ...legacy } = result
      return { ...legacy, status: 'pass' }
    }],
    ['unversioned extension', (result) => {
      const { contract_version: _ignored, ...unversioned } = result.subscription_navigation
      return { ...result, status: 'pass', subscription_navigation: unversioned }
    }],
    ['unversioned extension without recovery_attempts', (result) => {
      const { contract_version: _version, recovery_attempts: _recovery, ...unversioned } = result.subscription_navigation
      return { ...result, status: 'pass', subscription_navigation: unversioned }
    }],
  ])('preserves a legacy terminal status when the %s is recommitted', (_label, mutate) => {
    expect(normalizeScenarioResultStatus(
      mutate(recoveredSubscriptionResult()), legacyNavigationScenario(), { evidenceVerified: false },
    ).status).toBe('pass')
  })

  it.each([
    ['result extension absent', (result) => {
      const { subscription_navigation: _ignored, ...missing } = result
      return { ...missing, status: 'pass' }
    }],
    ['wrong result contract version', (result) => ({
      ...result, status: 'pass',
      subscription_navigation: { ...result.subscription_navigation, contract_version: 99 },
    })],
  ])('blocks a new current dispatch when the %s', (_label, mutate) => {
    expect(normalizeScenarioResultStatus(
      mutate(recoveredSubscriptionResult()), authoritativeNavigationScenario(), { evidenceVerified: true },
    ).status).toBe('blocked')
  })

  it.each([null, undefined, 'not-an-object', 42])('blocks current evidence with a %s observation without throwing', (bad) => {
    const result = recoveredSubscriptionResult()
    const observations = [...result.subscription_navigation.observations]
    observations[1] = bad

    expect(() => normalizeScenarioResultStatus({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }, authoritativeNavigationScenario(), { evidenceVerified: false })).not.toThrow()
    expect(normalizeScenarioResultStatus({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }, authoritativeNavigationScenario(), { evidenceVerified: false }).status).toBe('blocked')
  })

  it('fails a current-version result closed when recovery_attempts is missing', () => {
    const result = recoveredSubscriptionResult()
    const { recovery_attempts: _ignored, ...malformed } = result.subscription_navigation

    expect(normalizeScenarioResultStatus({
      ...result, status: 'pass', subscription_navigation: malformed,
    }, authoritativeNavigationScenario(), { evidenceVerified: true }).status).toBe('blocked')
  })
})
