import { describe, expect, it } from 'vitest'
import { advanceDispatchPool } from '../../lib/dispatch-control/advanceDispatchPool.mjs'

const request = (id, generation = 1) => ({ unit_id: id, generation, unit: { id, steps_total: 1 } })
const start = (id, attempt = 1) => ({ kind: 'scenario_start', id, scenario_id: id, attempt })
const end = (id, attempt = 1) => ({ kind: 'scenario_end', id, scenario_id: id, attempt })
const stalled = (id, attempt = 1) => ({ kind: 'scenario_attempt_stalled', id, scenario_id: id, attempt })
const objectEnd = (id, attempt = 1) => ({ kind: 'object_end', id, object_name: id, attempt })

describe('advanceDispatchPool', () => {
  it('counts only event-derived, unresolved starts as active slots', () => {
    const result = advanceDispatchPool({
      requests: [request('a'), request('b'), request('c')],
      events: [start('a'), start('b'), end('b')],
      observations: { a: { kind: 'missing' } },
      laneLimit: 2,
    })
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
  })

  it('treats a newer retry start as active even when an older attempt ended', () => {
    const result = advanceDispatchPool({
      requests: [request('a', 2), request('b')],
      events: [start('a', 1), end('a', 1), start('a', 2)],
      observations: { a: { kind: 'changing' } },
      laneLimit: 1,
    })
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(result.launches).toEqual([])
  })

  it('keeps a scenario active when an object with the same id ends at the same attempt', () => {
    const result = advanceDispatchPool({
      requests: [request('shared', 2), request('next')],
      events: [start('shared', 2), objectEnd('shared', 2)],
      observations: { shared: { kind: 'changing' } },
      laneLimit: 1,
    })

    expect(result.active.map((entry) => entry.unit_id)).toEqual(['shared'])
    expect(result.launches).toEqual([])
  })

  it('ignores an older end that arrives after a stalled attempt was retried', () => {
    const result = advanceDispatchPool({
      requests: [request('a', 2), request('b')],
      events: [start('a', 1), stalled('a', 1), start('a', 2), end('a', 1)],
      observations: { a: { kind: 'valid' } },
      laneLimit: 1,
    })

    expect(result.commits.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(result.launches.map((entry) => entry.unit_id)).toEqual(['b'])
  })

  it('still schedules the next retry when an older end arrives after the new start', () => {
    const result = advanceDispatchPool({
      requests: [request('a', 2)],
      events: [start('a', 1), stalled('a', 1), start('a', 2), end('a', 1)],
      observations: { a: { kind: 'stalled' } },
      terminations: { a: { status: 'confirmed' } },
      laneLimit: 1,
    })

    expect(result.retries).toEqual([{ unit_id: 'a', generation: 3 }])
    expect(result.launches).toEqual([expect.objectContaining({ unit_id: 'a', generation: 3 })])
  })

  it('launches the next eligible unit into a free slot while a sibling remains active', () => {
    const result = advanceDispatchPool({
      requests: [request('a'), request('b')],
      events: [start('a')],
      observations: { a: { kind: 'changing' } },
      laneLimit: 2,
    })
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(result.launches.map((entry) => entry.unit_id)).toEqual(['b'])
  })

  it('commits a valid output and frees its slot for the next request', () => {
    const result = advanceDispatchPool({
      requests: [request('a'), request('b')], events: [start('a')],
      observations: { a: { kind: 'valid', completedAt: '2026-08-25T09:45:00.000Z' } }, laneLimit: 1,
    })
    expect(result.commits.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(result.launches.map((entry) => entry.unit_id)).toEqual(['b'])
  })

  it('keeps a stalled retry active and suppresses launches until termination is confirmed', () => {
    const result = advanceDispatchPool({
      requests: [request('a')], events: [start('a', 1)],
      observations: { a: { kind: 'stalled' } }, laneLimit: 1,
    })
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(result.retries).toEqual([])
    expect(result.termination_required).toEqual([
      expect.objectContaining({ identity: { kind: 'scenario', unit_id: 'a', generation: 1 } }),
    ])
    expect(result.launches).toEqual([])
  })

  it('returns exhausted work separately and never launches it again', () => {
    const result = advanceDispatchPool({
      requests: [request('a', 3)], events: [start('a', 3)],
      observations: { a: { kind: 'stalled' } },
      terminations: { a: { status: 'confirmed' } }, laneLimit: 1,
    })
    expect(result.exhausted).toEqual([expect.objectContaining({ unit_id: 'a', syntheticResult: expect.objectContaining({ status: 'blocked' }) })])
    expect(result.launches).toEqual([])
  })

  it('does not launch a retained-live consumer onto a different account than its producer', () => {
    const result = advanceDispatchPool({
      requests: [
        request('other'),
        {
          unit_id: 's11-consumption',
          generation: 1,
          unit: {
            id: 's11-consumption',
            steps_total: 1,
            instance_requirement: 'retained_live_instance',
            producer_account_username: 'ai-admin-5',
          },
        },
        request('s12-authoring'),
      ],
      events: [start('other')],
      observations: { other: { kind: 'changing' } },
      laneLimit: 2,
      occupancy: [{ unit_id: 'other', account_username: 'ai-admin-2', lane: 2 }],
      laneAccounts: [
        { lane: 1, username: 'ai-admin-1' },
        { lane: 2, username: 'ai-admin-2' },
      ],
    })
    expect(result.launches.map((entry) => entry.unit_id)).toEqual(['s12-authoring'])
    expect(result.wait.eligible_unit_ids).toContain('s11-consumption')
    expect(result.wait.launched_unit_ids).toEqual(['s12-authoring'])
  })

  it('records affinity_wait when a retained-live consumer is skipped and nothing launches', () => {
    const result = advanceDispatchPool({
      requests: [{
        unit_id: 's11-consumption',
        generation: 1,
        unit: {
          id: 's11-consumption',
          steps_total: 1,
          instance_requirement: 'retained_live_instance',
          producer_account_username: 'ai-admin-5',
        },
      }],
      events: [],
      observations: {},
      laneLimit: 2,
      occupancy: [],
      laneAccounts: [
        { lane: 1, username: 'ai-admin-1' },
        { lane: 2, username: 'ai-admin-2' },
      ],
    })
    expect(result.launches.map((entry) => entry.unit_id)).toEqual([])
    expect(result.wait.reason).toBe('affinity_wait')
    expect(result.wait.eligible_unit_ids).toEqual(['s11-consumption'])
    expect(result.wait.launched_unit_ids).toEqual([])
  })

  it('launches a retained-live consumer when the producer account is free', () => {
    const result = advanceDispatchPool({
      requests: [{
        unit_id: 's11-consumption',
        generation: 1,
        unit: {
          id: 's11-consumption',
          steps_total: 1,
          instance_requirement: 'retained_live_instance',
          producer_account_username: 'ai-admin-5',
        },
      }],
      events: [],
      observations: {},
      laneLimit: 5,
      occupancy: [],
      laneAccounts: [
        { lane: 2, username: 'ai-admin-2' },
        { lane: 5, username: 'ai-admin-5' },
      ],
    })
    expect(result.launches.map((entry) => entry.unit_id)).toEqual(['s11-consumption'])
  })

  it('commits a valid sibling but launches no pending work while termination is outstanding', () => {
    const result = advanceDispatchPool({
      requests: [request('stalled'), request('done'), request('pending')],
      events: [start('stalled'), start('done')],
      observations: {
        stalled: { kind: 'stalled' },
        done: { kind: 'valid', completedAt: '2026-08-25T09:45:00.000Z' },
      },
      laneLimit: 3,
    })

    expect(result.commits.map((entry) => entry.unit_id)).toEqual(['done'])
    expect(result.termination_required).toHaveLength(1)
    expect(result.launches).toEqual([])
  })
})
