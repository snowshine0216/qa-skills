import { describe, expect, it } from 'vitest'
import { isConsumeCompatible } from '../../lib/coverage-contract/consumeCompatibility.mjs'
import { RECOVERY_REMOVE_ALL_FILTERS } from '../../lib/coverage-contract/initialStateCheck.mjs'

const producer = (overrides = {}) => ({
  fixtureOid: 'oid:library-report-11',
  accountUsername: 'ai-admin-5',
  requirement: 'retained_live_instance',
  viewFilterChips: ['Electronics'],
  instanceId: 'inst-w5',
  ...overrides,
})

describe('isConsumeCompatible — retained_live_instance', () => {
  it('rejects wrong-account consumption of retained_live_instance', () => {
    const result = isConsumeCompatible({
      producer: producer(),
      consumer: { requirement: 'retained_live_instance', accountUsername: 'ai-admin-2' },
      observed: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })
    expect(result.compatible).toBe(false)
    expect(result.reason).toBe('wrong_account')
    expect(result.recovery).toBeNull()
  })

  it('does not treat a missing consumer account as wrong_account', () => {
    const result = isConsumeCompatible({
      producer: producer(),
      consumer: { requirement: 'retained_live_instance' },
      observed: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })
    expect(result.compatible).toBe(true)
    expect(result.reason).not.toBe('wrong_account')
  })

  it('accepts the same account with a matching live instance and must not clear filters', () => {
    const result = isConsumeCompatible({
      producer: producer(),
      consumer: { requirement: 'retained_live_instance', accountUsername: 'ai-admin-5' },
      observed: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })
    expect(result.compatible).toBe(true)
    expect(result.recovery).toBeNull()
  })

  it('matches retained live instance by savedOid when instanceId is absent', () => {
    const result = isConsumeCompatible({
      producer: producer({ instanceId: undefined, savedOid: 'saved-A' }),
      consumer: { requirement: 'retained_live_instance', accountUsername: 'ai-admin-5' },
      observed: { savedOid: 'saved-A', viewFilterChips: ['Cameras'] },
    })
    expect(result.compatible).toBe(true)
    expect(result.reason).toBe('retained_live_match')
  })

  it('rejects retained live match when savedOid differs', () => {
    const result = isConsumeCompatible({
      producer: producer({ instanceId: undefined, savedOid: 'saved-A' }),
      consumer: { requirement: 'retained_live_instance', accountUsername: 'ai-admin-5' },
      observed: { savedOid: 'saved-B', viewFilterChips: ['Electronics'] },
    })
    expect(result.compatible).toBe(false)
    expect(result.reason).toBe('wrong_instance')
  })
})

describe('isConsumeCompatible — fresh_instance leftover filters', () => {
  it('rejects a same-account stale Electronics filter when the oracle is a clean filter', () => {
    const result = isConsumeCompatible({
      producer: producer({ accountUsername: 'ai-admin-2', requirement: 'fresh_instance' }),
      consumer: {
        requirement: 'fresh_instance',
        accountUsername: 'ai-admin-2',
        oracle: 'clean_filter',
      },
      observed: { viewFilterChips: ['Electronics'] },
    })
    expect(result.compatible).toBe(false)
    expect(result.reason).toBe('stale_filters')
    expect(result.recovery).toBeNull()
  })

  it('allows Filter Data Remove All Filters only when the oracle is the unfiltered saved object', () => {
    const result = isConsumeCompatible({
      producer: producer({ accountUsername: 'ai-admin-2', requirement: 'fresh_instance' }),
      consumer: {
        requirement: 'fresh_instance',
        accountUsername: 'ai-admin-2',
        oracle: 'unfiltered_saved_object',
      },
      observed: { viewFilterChips: ['Electronics'] },
    })
    expect(result.compatible).toBe(true)
    expect(result.recovery).toBe(RECOVERY_REMOVE_ALL_FILTERS)
  })

  it('never recovers retained live state by clearing the producer Keep Only filter', () => {
    const result = isConsumeCompatible({
      producer: producer(),
      consumer: {
        requirement: 'retained_live_instance',
        accountUsername: 'ai-admin-5',
        oracle: 'unfiltered_saved_object',
      },
      observed: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    })
    expect(result.recovery).toBeNull()
  })
})
