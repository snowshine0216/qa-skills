import { describe, test, expect } from 'vitest'
import { evaluateBreaker } from '../src/breaker.mjs'

const cfg = { minSamples: 5, maxErrorRate: 0.1, maxP99Ms: 1000 }
const ok = (n) => Array.from({ length: n }, () => ({ ms: 10, status: 202, ok: true }))

describe('evaluateBreaker', () => {
  test('does not trip before minSamples are collected', () => {
    const samples = [{ ms: 99999, status: 500, ok: false }] // awful, but only 1 sample
    expect(evaluateBreaker(samples, cfg).tripped).toBe(false)
  })

  test('does not trip on a healthy window', () => {
    expect(evaluateBreaker(ok(10), cfg).tripped).toBe(false)
  })

  test('trips when error rate exceeds the threshold', () => {
    const samples = [...ok(8), { ms: 10, status: 500, ok: false }, { ms: 10, status: 500, ok: false }]
    const r = evaluateBreaker(samples, cfg)
    expect(r.tripped).toBe(true)
    expect(r.reason).toMatch(/error rate/i)
  })

  test('trips when p99 latency exceeds the threshold', () => {
    const samples = [...ok(9), { ms: 5000, status: 202, ok: true }]
    const r = evaluateBreaker(samples, cfg)
    expect(r.tripped).toBe(true)
    expect(r.reason).toMatch(/p99/i)
  })
})
