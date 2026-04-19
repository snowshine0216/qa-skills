import { describe, it, expect, vi } from 'vitest'
import { runWithSlidingWindow } from '../sliding-semaphore.mjs'

// Helper: create a delayed task that records when it started/finished
function makeTimedTask(label, delayMs, results) {
  return async () => {
    const startedAt = Date.now()
    await new Promise(resolve => setTimeout(resolve, delayMs))
    const finishedAt = Date.now()
    results.push({ label, startedAt, finishedAt })
    return label
  }
}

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
    // With concurrency=2: tasks 0 and 1 start immediately.
    // Task 0 finishes fast (10ms), task 2 should start before task 1 finishes (50ms).
    const startTimes = {}
    const FAST = 10
    const SLOW = 80

    const tasks = [
      async () => { startTimes[0] = Date.now(); await new Promise(r => setTimeout(r, FAST)); return 0 },
      async () => { startTimes[1] = Date.now(); await new Promise(r => setTimeout(r, SLOW)); return 1 },
      async () => { startTimes[2] = Date.now(); await new Promise(r => setTimeout(r, FAST)); return 2 },
    ]

    const t0 = Date.now()
    await runWithSlidingWindow(tasks, 2)

    // Task 2 should start shortly after task 0 finishes (~10ms from start),
    // well before task 1 finishes (~80ms from start).
    // Allow generous tolerance: task 2 must start before 60ms elapsed.
    expect(startTimes[2] - t0).toBeLessThan(60)
  })

  it('preserves result order regardless of completion order', async () => {
    // Task 0 is slow (50ms), task 1 is fast (5ms) — task 1 finishes first,
    // but result at index 0 must still correspond to task 0.
    const tasks = [
      async () => { await new Promise(r => setTimeout(r, 50)); return 'slow' },
      async () => { await new Promise(r => setTimeout(r, 5));  return 'fast' },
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
})
