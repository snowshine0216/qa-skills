import { describe, test, expect } from 'vitest'
import { expandStages, drive, runStages } from '../src/pool.mjs'

describe('expandStages', () => {
  test('passes a fixed-concurrency stage through as one step', () => {
    const steps = expandStages([{ name: 'sustain', concurrency: 200, durationSec: 600 }])
    expect(steps).toEqual([{ name: 'sustain', concurrency: 200, durationMs: 600000 }])
  })

  test('expands a ramp into linear steps ending at the target concurrency', () => {
    const steps = expandStages([{ name: 'ramp', from: 0, to: 200, rampSec: 120 }])
    expect(steps.length).toBe(10)
    expect(steps.at(-1).concurrency).toBe(200)
    expect(steps.reduce((a, s) => a + s.durationMs, 0)).toBe(120000)
  })
})

describe('drive', () => {
  test('never exceeds the concurrency level and honors shouldStop', async () => {
    let active = 0
    let maxActive = 0
    let n = 0
    const makeRequest = async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await Promise.resolve()
      n++
      active--
      return { ms: 1, status: 202, ok: true }
    }
    const samples = await drive({ concurrency: 10, makeRequest, shouldStop: () => n >= 100 })
    expect(maxActive).toBe(10)
    expect(samples.length).toBeGreaterThanOrEqual(100)
  })
})

describe('drive — array (multi-sample) returns', () => {
  test('flattens an array result into individual samples', async () => {
    let n = 0
    const makeRequest = async () => {
      n++
      return [
        { api: 'a', ms: 1, status: 201, ok: true },
        { api: 'b', ms: 2, status: 500, ok: true },
        { api: 'c', ms: 3, status: 202, ok: true },
      ]
    }
    const samples = await drive({ concurrency: 2, makeRequest, shouldStop: () => n >= 4 })
    expect(samples.length % 3).toBe(0)
    expect(samples.filter((s) => s.api === 'a').length).toBe(samples.length / 3)
  })
})

describe('runStages', () => {
  const okReq = async () => ({ ms: 5, status: 202, ok: true })

  test('runs each stage until its deadline using the injected clock', async () => {
    let t = 0
    const now = () => (t += 1) // advances 1ms per call
    const result = await runStages({
      stages: [{ name: 'a', concurrency: 2, durationSec: 0.01 }], // 10ms deadline
      breaker: { windowSec: 10, minSamples: 1000, maxErrorRate: 1, maxP99Ms: Infinity },
      makeRequest: okReq,
      now,
    })
    expect(result.aborted).toBe(false)
    expect(result.samples.length).toBeGreaterThan(0)
  })

  test('attaches a per-stage summary with an error rate', async () => {
    let t = 0
    const now = () => (t += 1)
    const result = await runStages({
      stages: [{ name: 'a', concurrency: 2, durationSec: 0.01 }],
      breaker: { windowSec: 10, minSamples: 1000, maxErrorRate: 1, maxP99Ms: Infinity },
      makeRequest: okReq,
      now,
    })
    expect(result.perStage[0].summary.errorRate).toBe(0)
    expect(result.perStage[0].summary.byStatus).toHaveProperty('202')
  })

  test('aborts early and reports a reason when the breaker trips', async () => {
    let t = 0
    const now = () => (t += 1)
    const failReq = async () => ({ ms: 5, status: 500, ok: false })
    const result = await runStages({
      stages: [{ name: 'a', concurrency: 4, durationSec: 100 }], // long deadline; breaker should end it
      breaker: { windowSec: 1000, minSamples: 5, maxErrorRate: 0.1, maxP99Ms: Infinity },
      makeRequest: failReq,
      now,
    })
    expect(result.aborted).toBe(true)
    expect(result.reason).toMatch(/error rate/i)
  })
})
