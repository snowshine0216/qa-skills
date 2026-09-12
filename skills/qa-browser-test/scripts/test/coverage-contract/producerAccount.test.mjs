import { describe, expect, it } from 'vitest'
import { resolveProducerAccountUsername } from '../../lib/coverage-contract/producerAccount.mjs'

describe('resolveProducerAccountUsername', () => {
  it('prefers a matching dispatch ledger account_username', () => {
    expect(resolveProducerAccountUsername({
      unitId: 'scenario-01--Library-Report--authoring',
      dispatches: [
        { unit_id: 'other', account_username: 'ai-admin-1' },
        { unit_id: 'scenario-01--Library-Report--authoring', account_username: 'ai-admin-5' },
      ],
      laneAuth: { lanes: [{ session: 'qa-w2', user: 'ai-admin-2' }] },
    })).toBe('ai-admin-5')
  })

  it('falls back to lane_auth user whose session matches a start/dispatch session', () => {
    expect(resolveProducerAccountUsername({
      unitId: 'scenario-01--Library-Report--authoring',
      dispatches: [
        { unit_id: 'scenario-01--Library-Report--authoring', session: 'qa-run-w2', lane_session: 'qa-run-w2' },
      ],
      events: [
        { kind: 'scenario_start', id: 'scenario-01--Library-Report--authoring', session: 'qa-run-w2' },
      ],
      laneAuth: {
        lanes: [
          { lane: 1, session: 'qa-run-w1', user: 'ai-admin-1' },
          { lane: 2, session: 'qa-run-w2', user: 'ai-admin-5' },
        ],
      },
    })).toBe('ai-admin-5')
  })

  it('omits the username rather than guessing a default user', () => {
    expect(resolveProducerAccountUsername({
      unitId: 'scenario-01--Library-Report--authoring',
      dispatches: [],
      events: [],
      laneAuth: { lanes: [{ lane: 1, session: 'qa-run-w1', user: 'ai-admin-1' }] },
    })).toBeNull()
  })

  it('does not mutate its inputs', () => {
    const input = {
      unitId: 'u1',
      dispatches: [{ unit_id: 'u1', account_username: 'ai-admin-5' }],
      events: [{ kind: 'scenario_start', id: 'u1' }],
      laneAuth: { lanes: [{ session: 's1', user: 'ai-admin-1' }] },
    }
    const copy = JSON.parse(JSON.stringify(input))
    resolveProducerAccountUsername(input)
    expect(input).toEqual(copy)
  })
})
