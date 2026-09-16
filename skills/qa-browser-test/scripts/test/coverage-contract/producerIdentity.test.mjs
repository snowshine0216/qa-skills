import { describe, expect, it } from 'vitest'
import {
  buildProducerIdentity,
  digestInstanceState,
} from '../../lib/coverage-contract/producerIdentity.mjs'

describe('buildProducerIdentity', () => {
  it('identifies a producer by fixture OID, account username, instance-state digest, and requirement', () => {
    const identity = buildProducerIdentity({
      fixtureOid: 'oid:library-report-11',
      accountUsername: 'ai-admin-5',
      password: 'must-never-appear',
      instanceState: {
        viewFilterChips: ['Electronics'],
        promptAnswers: { Category: 'Cameras' },
        instanceId: 'inst-w5',
      },
      requirement: 'retained_live_instance',
    })
    expect(identity.fixtureOid).toBe('oid:library-report-11')
    expect(identity.accountUsername).toBe('ai-admin-5')
    expect(identity.requirement).toBe('retained_live_instance')
    expect(identity.instanceStateDigest).toBe(digestInstanceState({
      viewFilterChips: ['Electronics'],
      promptAnswers: { Category: 'Cameras' },
      instanceId: 'inst-w5',
    }))
    expect(JSON.stringify(identity)).not.toMatch(/password|must-never-appear/)
  })

  it('does not mutate the input record', () => {
    const input = {
      fixtureOid: 'oid:1',
      accountUsername: 'ai-admin-5',
      instanceState: { viewFilterChips: ['Electronics'] },
      requirement: 'saved_object',
    }
    const copy = JSON.parse(JSON.stringify(input))
    buildProducerIdentity(input)
    expect(input).toEqual(copy)
  })
})

describe('digestInstanceState', () => {
  it('changes when view-filter chips change', () => {
    const electronics = digestInstanceState({ viewFilterChips: ['Electronics'] })
    const empty = digestInstanceState({ viewFilterChips: [] })
    expect(electronics).not.toBe(empty)
  })

  it('is order-independent for chips', () => {
    expect(digestInstanceState({ viewFilterChips: ['Electronics', 'Cameras'] }))
      .toBe(digestInstanceState({ viewFilterChips: ['Cameras', 'Electronics'] }))
  })

  it('treats savedOid as instanceId when instanceId is absent', () => {
    const chips = { viewFilterChips: ['Electronics'] }
    const fromSavedOid = digestInstanceState({ ...chips, savedOid: 'inst-w5' })
    const fromInstanceId = digestInstanceState({ ...chips, instanceId: 'inst-w5' })
    expect(fromSavedOid).toBe(fromInstanceId)
    expect(fromSavedOid).not.toBe(digestInstanceState(chips))

    const identity = buildProducerIdentity({
      fixtureOid: 'oid:library-report-11',
      instanceState: { savedOid: 'inst-w5', viewFilterChips: ['Electronics'] },
    })
    expect(identity.instanceStateDigest).toBe(fromInstanceId)
    expect(identity.instanceStateDigest).not.toBeNull()
  })
})
