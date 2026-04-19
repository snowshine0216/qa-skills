import { describe, it, expect } from 'vitest'
import { runWithSlidingWindow } from '../sliding-semaphore.mjs'

describe('runWithSlidingWindow', () => {
  it('runs all tasks and returns all results in input order', async () => {
    const tasks = [
      async () => 'a',
      async () => 'b',
      async () => 'c',
    ]
    const results = await runWithSlidingWindow(tasks, 2)
    expect(results).toEqual(['a', 'b', 'c'])
  })

  it('returns empty array for empty task list', async () => {
    const results = await runWithSlidingWindow([], 5)
    expect(results).toEqual([])
  })

  it('returns single result for single task', async () => {
    const results = await runWithSlidingWindow([async () => 42], 5)
    expect(results).toEqual([42])
  })

  it('never exceeds the concurrency cap', async () => {
    const concurrency = 3
    let active = 0
    let maxActive = 0

    const tasks = Array.from({ length: 10 }, (_, i) => async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise(resolve => setTimeout(resolve, 5))
      active--
      return i
    })

    await runWithSlidingWindow(tasks, concurrency)
    expect(maxActive).toBeLessThanOrEqual(concurrency)
  })

  it('starts next task as soon as a slot opens (true sliding window)', async () => {
    // Deterministic proof of sliding-window behavior — no wall-clock timing:
    // - concurrency=2, so tasks 0 and 1 start immediately.
    // - task 0 finishes synchronously; task 1 is held indefinitely by a gate.
    // - task 2 MUST start (and finish) before task 1's gate is released,
    //   which proves the worker picks up the next task as soon as its slot
    //   opens (rather than waiting for the whole batch to drain).
    const events = []
    let releaseTask1
    const task1Gate = new Promise(resolve => { releaseTask1 = resolve })

    const tasks = [
      async () => { events.push('task0:start'); events.push('task0:end'); return 0 },
      async () => { events.push('task1:start'); await task1Gate; events.push('task1:end'); return 1 },
      async () => { events.push('task2:start'); events.push('task2:end'); return 2 },
    ]

    const runPromise = runWithSlidingWindow(tasks, 2)

    // Drain pending microtasks so tasks 0 and 2 complete on worker 0 while
    // worker 1 is still blocked on task 1's gate. Number of ticks is generous
    // (>> number of awaits in the state machine) so the test is robust without
    // depending on scheduler timing.
    for (let i = 0; i < 20; i++) await Promise.resolve()

    expect(events).toContain('task2:end')
    expect(events).not.toContain('task1:end')

    releaseTask1()
    const results = await runPromise
    expect(results).toEqual([0, 1, 2])
  })

  it('preserves result order regardless of completion order', async () => {
    // Deterministic: task 0 is gated so it only resolves after task 1 has
    // already completed. Task 1 finishes first, but result[0] must still be
    // the value from task 0.
    let releaseSlow
    const slowGate = new Promise(resolve => { releaseSlow = resolve })

    const tasks = [
      async () => { await slowGate; return 'slow' },
      async () => { releaseSlow(); return 'fast' },
    ]
    const results = await runWithSlidingWindow(tasks, 2)
    expect(results[0]).toBe('slow')
    expect(results[1]).toBe('fast')
  })

  it('handles tasks that reject — propagates the error', async () => {
    const tasks = [
      async () => 'ok',
      async () => { throw new Error('boom') },
      async () => 'also-ok',
    ]
    await expect(runWithSlidingWindow(tasks, 2)).rejects.toThrow('boom')
  })

  it('runs all tasks with concurrency cap equal to task count', async () => {
    const tasks = Array.from({ length: 4 }, (_, i) => async () => i * 2)
    const results = await runWithSlidingWindow(tasks, 4)
    expect(results).toEqual([0, 2, 4, 6])
  })

  it('runs all tasks with concurrency cap of 1 (sequential)', async () => {
    const order = []
    const tasks = [
      async () => { order.push(1); return 1 },
      async () => { order.push(2); return 2 },
      async () => { order.push(3); return 3 },
    ]
    const results = await runWithSlidingWindow(tasks, 1)
    expect(results).toEqual([1, 2, 3])
    expect(order).toEqual([1, 2, 3])
  })

  it('runs more tasks than the concurrency cap without dropping any', async () => {
    const count = 20
    const concurrency = 5
    const tasks = Array.from({ length: count }, (_, i) => async () => i)
    const results = await runWithSlidingWindow(tasks, concurrency)
    expect(results).toHaveLength(count)
    expect(results).toEqual(Array.from({ length: count }, (_, i) => i))
  })

  it.each([
    ['zero', 0],
    ['negative', -3],
    ['NaN', NaN],
    ['non-number', 'abc'],
    ['undefined', undefined],
  ])('clamps invalid concurrency (%s) to at least 1 instead of silently no-op', async (_label, badValue) => {
    const tasks = [async () => 'a', async () => 'b', async () => 'c']
    const results = await runWithSlidingWindow(tasks, badValue)
    expect(results).toEqual(['a', 'b', 'c'])
  })
})
