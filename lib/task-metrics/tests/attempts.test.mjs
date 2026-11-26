import { describe, it, expect } from 'vitest'
import { appendAttempt, totalsOf } from '../attempts.mjs'
import { validateTaskMetrics } from '../validate.mjs'
import { ownerExample, unavailableExample } from './fixtures.mjs'

const reReview = { kind: 're-review', started_at: '2026-11-26T15:00:00+08:00', ended_at: '2026-11-26T15:01:00+08:00', outcome: 'IMAGE', model: 'claude-sonnet-5-5', elapsed_seconds: 60, llm_cost_usd: 0.2 }

describe('totalsOf', () => {
  it('sums elapsed time and cost over the attempts', () => {
    const t = totalsOf(ownerExample().attempts)
    expect(t.attempt).toBe(2)
    expect(t.elapsed_seconds).toBe(240)
    expect(t.llm_cost_usd).toBeCloseTo(0.82, 9)
  })

  it('gives a null cost when any attempt cost is null', () => {
    expect(totalsOf(unavailableExample().attempts).llm_cost_usd).toBeNull()
  })

  it('gives zeros for no attempts', () => {
    expect(totalsOf([])).toEqual({ attempt: 0, elapsed_seconds: 0, llm_cost_usd: 0 })
  })
})

describe('appendAttempt', () => {
  it('numbers the new attempt and recomputes the totals', () => {
    const next = appendAttempt(ownerExample(), reReview)
    expect(next.attempts.at(-1)).toEqual({ n: 3, ...reReview })
    expect(next.attempt).toBe(3)
    expect(next.elapsed_seconds).toBe(300)
    expect(next.llm_cost_usd).toBeCloseTo(1.02, 9)
    expect(validateTaskMetrics(next)).toEqual([])
  })

  it('overrides any n the caller gave', () => {
    expect(appendAttempt(ownerExample(), { ...reReview, n: 9 }).attempts.at(-1).n).toBe(3)
  })

  it('never mutates the record and keeps earlier entries unchanged', () => {
    const record = ownerExample()
    const before = structuredClone(record)
    const next = appendAttempt(Object.freeze(record), reReview)
    expect(record).toEqual(before)
    expect(next.attempts.slice(0, 2)).toEqual(before.attempts)
    expect(next).not.toBe(record)
  })

  it('starts a record with no attempts at n = 1', () => {
    const empty = { ...ownerExample(), attempts: [], attempt: 0, elapsed_seconds: 0, llm_cost_usd: 0 }
    const next = appendAttempt(empty, reReview)
    expect(next.attempts).toEqual([{ n: 1, ...reReview }])
    expect(next.llm_cost_usd).toBeCloseTo(0.2, 9)
  })

  it('keeps a null total when the new attempt cost is unknown', () => {
    const next = appendAttempt(unavailableExample(), { ...reReview, llm_cost_usd: null })
    expect(next.llm_cost_usd).toBeNull()
    expect(validateTaskMetrics(next)).toEqual([])
  })
})
