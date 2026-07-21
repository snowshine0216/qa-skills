// skills/qa-browser-test/scripts/test/laneScheduler.test.mjs
import { describe, it, expect } from 'vitest'
import { assignLanes, buildDispatchTasks } from '../../lib/browser-session/laneScheduler.mjs'
import { runWithSlidingWindow } from '../../../../ci-batch-report/scripts/sliding-semaphore.mjs'

describe('assignLanes', () => {
  it('round-robins scenario ids across N lanes', () => {
    const out = assignLanes(['s1', 's2', 's3', 's4', 's5'], 2)
    expect(out).toEqual([
      { id: 's1', lane: 1 },
      { id: 's2', lane: 2 },
      { id: 's3', lane: 1 },
      { id: 's4', lane: 2 },
      { id: 's5', lane: 1 },
    ])
  })

  it('clamps lanes to >= 1', () => {
    expect(assignLanes(['a', 'b'], 0)).toEqual([{ id: 'a', lane: 1 }, { id: 'b', lane: 1 }])
  })

  it('returns [] for no scenarios', () => {
    expect(assignLanes([], 4)).toEqual([])
  })

  it('throws a contextual error when scenarioIds is null/undefined', () => {
    expect(() => assignLanes(null, 2)).toThrow(/assignLanes: scenarioIds must be an array/)
    expect(() => assignLanes(undefined, 2)).toThrow(/assignLanes: scenarioIds must be an array/)
  })

  it('throws a contextual error when scenarioIds is a non-array value', () => {
    expect(() => assignLanes('s1', 2)).toThrow(/assignLanes: scenarioIds must be an array, got string/)
  })
})

describe('buildDispatchTasks', () => {
  it('builds one thunk per scenario that calls the injected dispatcher with id + lane session', async () => {
    const calls = []
    const dispatch = async ({ id, laneSession, generation }) => {
      calls.push({ id, laneSession, generation })
      return { id, status: 'pass' }
    }
    const tasks = buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1 }, { id: 's2', lane: 2 }],
      laneSessions: ['qa-r-w1', 'qa-r-w2'],
      dispatch,
    })
    expect(tasks).toHaveLength(2)
    const results = await Promise.all(tasks.map((t) => t()))
    expect(results).toEqual([{ id: 's1', status: 'pass' }, { id: 's2', status: 'pass' }])
    expect(calls).toEqual([
      { id: 's1', laneSession: 'qa-r-w1', generation: 1 },
      { id: 's2', laneSession: 'qa-r-w2', generation: 1 },
    ])
  })

  it('passes the generation through when provided per-assignment', async () => {
    const seen = []
    const dispatch = async (arg) => { seen.push(arg.generation); return null }
    const tasks = buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1, generation: 3 }],
      laneSessions: ['qa-r-w1'],
      dispatch,
    })
    await tasks[0]()
    expect(seen).toEqual([3])
  })

  it('throws a contextual error when laneSessions is shorter than the max assigned lane', () => {
    const dispatch = async () => null
    expect(() => buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1 }, { id: 's2', lane: 2 }],
      laneSessions: ['qa-r-w1'], // only 1 session, but assignment references lane 2
      dispatch,
    })).toThrow(/buildDispatchTasks: laneSessions has 1 entr.* but an assignment references lane 2/)
  })

  it('throws a contextual error when laneSessions is not an array', () => {
    const dispatch = async () => null
    expect(() => buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1 }],
      laneSessions: undefined,
      dispatch,
    })).toThrow(/buildDispatchTasks: laneSessions must be an array/)
  })

  it('does not require laneSessions when there are no assignments', () => {
    const dispatch = async () => null
    expect(buildDispatchTasks({ assignments: [], laneSessions: [], dispatch })).toEqual([])
  })

  it('throws when an assignment is missing a positive-integer lane (no silent undefined dispatch)', () => {
    const dispatch = async () => null
    expect(() => buildDispatchTasks({
      assignments: [{ id: 's1' }], // no .lane → would make maxLane NaN and slip past the length guard
      laneSessions: ['qa-r-w1'],
      dispatch,
    })).toThrow(/buildDispatchTasks: each assignment needs a positive integer lane/)
  })

  it('feeds the thunks to runWithSlidingWindow with a concurrency cap (the §6.1 fan-out reuse)', async () => {
    let live = 0
    let maxLive = 0
    const dispatch = async () => {
      live += 1
      maxLive = Math.max(maxLive, live)
      await new Promise((r) => setTimeout(r, 5))
      live -= 1
      return 'ok'
    }
    const assignments = assignLanes(['a', 'b', 'c', 'd', 'e'], 2)
    const tasks = buildDispatchTasks({ assignments, laneSessions: ['qa-r-w1', 'qa-r-w2'], dispatch })
    const results = await runWithSlidingWindow(tasks, 2)
    expect(results).toEqual(['ok', 'ok', 'ok', 'ok', 'ok'])
    expect(maxLive).toBeLessThanOrEqual(2) // fan-out capped at the lane count
  })
})
