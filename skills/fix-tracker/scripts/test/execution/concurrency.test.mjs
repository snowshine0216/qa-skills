import { describe, expect, it } from 'vitest'
import { createLimiter, mapConcurrent } from '../../lib/execution/concurrency.mjs'

describe('concurrency', () => {
  it('bounds concurrent mapper work while preserving input order', async () => {
    let active = 0
    let peak = 0
    const result = await mapConcurrent([3, 2, 1], 2, async (value) => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, value))
      active -= 1
      return value * 2
    })
    expect(result).toEqual([6, 4, 2])
    expect(peak).toBeLessThanOrEqual(2)
  })

  it('shares a reusable limiter across independent calls', async () => {
    const limiter = createLimiter(1)
    const result = await Promise.all([limiter.run(() => 1), limiter.run(() => 2)])
    expect(result).toEqual([1, 2])
  })
})
