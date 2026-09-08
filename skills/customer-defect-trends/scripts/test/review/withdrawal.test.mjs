import { describe, expect, it } from 'vitest'
import { suspendGroups, withdrawField } from '../../lib/review/withdrawal.mjs'

describe('withdrawField', () => {
  it('withdrawal preserves history; suspension broadens when unbounded', () => {
    const previous = Object.freeze({
      type: 'auto_accepted',
      value: 'missed-test',
      currentlyVerified: true,
      snapshotId: 'snap-1',
    })
    const withdrawn = withdrawField({
      previous,
      reason: 'contradiction',
      evidenceChange: 'source-digest-changed',
      scope: 'rca',
    })
    expect(withdrawn.currentlyVerified).toBe(false)
    expect(withdrawn.history).toHaveLength(2)
    expect(withdrawn.history[0]).toEqual(previous)
    expect(withdrawn.history[1]).toMatchObject({
      type: 'withdrawn',
      reason: 'contradiction',
      evidenceChange: 'source-digest-changed',
      scope: 'rca',
    })
    expect(previous.currentlyVerified).toBe(true)

    const bounded = suspendGroups({
      groups: [{ id: 'rca:missed-test' }],
      reason: 'systematic-error',
      unbounded: false,
    })
    expect(bounded.broadened).toBe(false)
    expect(bounded.suspended).toEqual(['rca:missed-test'])

    const unbounded = suspendGroups({
      groups: [{ id: 'rca:missed-test' }, { id: 'rca:no-test' }],
      reason: 'drift',
      unbounded: true,
    })
    expect(unbounded.broadened).toBe(true)
    expect(unbounded.suspended).toEqual(['rca:missed-test', 'rca:no-test'])
    expect(unbounded.currentlyVerified).toBe(false)
  })
})
