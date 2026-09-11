import { describe, expect, it } from 'vitest'
import { applyAccountAffinity } from '../../lib/coverage-contract/laneAffinity.mjs'

const LANE_ACCOUNTS = [
  { lane: 1, username: 'ai-admin-1' },
  { lane: 2, username: 'ai-admin-2' },
  { lane: 3, username: 'ai-admin-3' },
  { lane: 4, username: 'ai-admin-4' },
  { lane: 5, username: 'ai-admin-5' },
]

describe('applyAccountAffinity', () => {
  it('pins a retained-live consumer to the producer account instead of a different round-robin lane', () => {
    const assigned = applyAccountAffinity(
      [
        { id: 's11-consumption', lane: 1 },
        { id: 's12-authoring', lane: 2 },
      ],
      {
        affinity: {
          's11-consumption': {
            requirement: 'retained_live_instance',
            producerLane: 5,
            producerAccount: 'ai-admin-5',
          },
        },
        laneAccounts: LANE_ACCOUNTS,
      },
    )
    expect(assigned.find((row) => row.id === 's11-consumption').lane).toBe(5)
    expect(assigned.find((row) => row.id === 's12-authoring').lane).not.toBe(5)
  })

  it('does not mutate the input assignments', () => {
    const assignments = [{ id: 's11-consumption', lane: 1 }]
    const copy = JSON.parse(JSON.stringify(assignments))
    applyAccountAffinity(assignments, {
      affinity: {
        's11-consumption': { requirement: 'retained_live_instance', producerLane: 5 },
      },
      laneAccounts: LANE_ACCOUNTS,
    })
    expect(assignments).toEqual(copy)
  })
})
