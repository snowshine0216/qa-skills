import { describe, test, expect } from 'vitest'
import { planPilotStages, findKnee } from '../src/pilot.mjs'

describe('planPilotStages', () => {
  test('maps concurrency levels to fixed hold stages', () => {
    const stages = planPilotStages([1, 2, 4], 20)
    expect(stages).toEqual([
      { name: 'pilot-c1', concurrency: 1, durationSec: 20 },
      { name: 'pilot-c2', concurrency: 2, durationSec: 20 },
      { name: 'pilot-c4', concurrency: 4, durationSec: 20 },
    ])
  })
})

describe('findKnee', () => {
  const stage = (concurrency, errorRate, count = 100) => ({
    name: `pilot-c${concurrency}`,
    concurrency,
    count,
    summary: { errorRate, latency: { p99: 100 }, byStatus: {} },
  })

  test('returns the highest concurrency whose error rate stays within budget', () => {
    const perStage = [stage(1, 0), stage(2, 0), stage(4, 0.02), stage(8, 0.4)]
    const knee = findKnee(perStage, 0.1)
    expect(knee.concurrency).toBe(4)
  })

  test('ignores stages with no successful samples', () => {
    const perStage = [stage(1, 0), stage(2, 0, 0)] // c2 ran nothing
    expect(findKnee(perStage, 0.1).concurrency).toBe(1)
  })

  test('returns null when every stage breaches the budget', () => {
    const perStage = [stage(1, 0.5), stage(2, 0.9)]
    expect(findKnee(perStage, 0.1)).toBeNull()
  })
})
