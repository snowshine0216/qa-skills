import { describe, it, expect } from 'vitest'
import { bucketUsage } from '../windowBuckets.mjs'
import { LLM_RATE_AUTHORITY } from '../../metrics/rateAuthority.mjs'

const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const rates = LLM_RATE_AUTHORITY
const entry = (hhmmss, over = {}) => ({
  ts: T(hhmmss), model: 'claude-opus-5-5', input: 1_000_000, output: 0, cacheRead: 0, cacheCreation: 0, ...over,
})
const WINDOWS = [
  { name: 'run-a', start: T('10:00:00'), end: T('10:10:00') },
  { name: 'run-b', start: T('10:20:00'), end: T('10:30:00') },
]

describe('bucketUsage', () => {
  it('puts each entry in the window that holds its ts and the rest in outside', () => {
    const usage = [entry('10:05:00'), entry('10:15:00'), entry('10:25:00'), entry('10:26:00')]
    const res = bucketUsage({ usage, windows: WINDOWS, rates })
    expect(res.buckets.map((b) => [b.name, b.entries.length])).toEqual([['run-a', 1], ['run-b', 2]])
    expect(res.outside.entries.map((e) => e.ts)).toEqual([T('10:15:00')])
  })

  it('prices each bucket by model with the rollup rate rules', () => {
    const usage = [entry('10:05:00'), entry('10:06:00', { model: 'claude-sonnet-5-5' })]
    const [a] = bucketUsage({ usage, windows: WINDOWS, rates }).buckets
    expect(a.tokens.input).toBe(2_000_000)
    expect(Object.keys(a.byModel).sort()).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5'])
    expect(a.usd).toBeCloseTo(15 + 3)
  })

  it('an unpriced model nulls the bucket usd but keeps its tokens', () => {
    const [a] = bucketUsage({ usage: [entry('10:05:00', { model: 'mystery' })], windows: WINDOWS, rates }).buckets
    expect(a.usd).toBeNull()
    expect(a.tokens.input).toBe(1_000_000)
  })

  it('accepts epoch-ms bounds and gives a shared boundary to the later-opened window', () => {
    const windows = [
      { name: 'outer', start: Date.parse(T('10:00:00')), end: Date.parse(T('10:30:00')) },
      { name: 'inner', start: Date.parse(T('10:10:00')), end: Date.parse(T('10:20:00')) },
    ]
    const res = bucketUsage({ usage: [entry('10:15:00'), entry('10:25:00')], windows, rates })
    expect(res.buckets.map((b) => [b.name, b.entries.length])).toEqual([['outer', 1], ['inner', 1]])
  })

  it('an empty window is measured zero, not null, and its bounds are echoed', () => {
    const res = bucketUsage({ usage: [], windows: WINDOWS, rates })
    expect(res.buckets[0]).toMatchObject({ name: 'run-a', start: T('10:00:00'), end: T('10:10:00'), entries: [], usd: 0 })
    expect(res.buckets[0].tokens).toEqual({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
    expect(res.outside.entries).toEqual([])
  })

  it('does not mutate its inputs', () => {
    const input = Object.freeze({
      usage: Object.freeze([Object.freeze(entry('10:05:00'))]),
      windows: Object.freeze(WINDOWS.map((w) => Object.freeze({ ...w }))),
      rates,
    })
    expect(() => bucketUsage(input)).not.toThrow()
  })
})
