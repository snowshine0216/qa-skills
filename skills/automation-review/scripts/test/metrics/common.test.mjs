import { describe, expect, it } from 'vitest'
import { normalizeCosts } from '../../lib/metrics/common.mjs'

const a = (kind, cost, extra = {}) => ({ kind, started_at: '2026-11-26T04:00:00Z', ended_at: '2026-11-26T04:01:00Z', outcome: 'ok', model: 'm', elapsed_seconds: 60, llm_cost_usd: cost, ...extra })

describe('normalizeCosts', () => {
  it('rule-only is a known zero, reported', () => {
    expect(normalizeCosts([a('rule', null)])).toEqual({ source: 'reported', attempts: [a('rule', 0)] })
  })
  it('any unknown cost makes every cost null, unavailable', () => {
    expect(normalizeCosts([a('judge', 0.4), a('scheduled-analyze', null, { cost_source: 'reported' })]).source).toBe('unavailable')
  })
  it('all transcript-priced stays transcript', () => {
    expect(normalizeCosts([a('judge', 0.4), a('hand', 0.3)]).source).toBe('transcript')
  })
  it('a priced list holding a reported attempt is reported (costSourceOf), never relabelled transcript', () => {
    const attempts = [a('review', 0, { cost_source: 'reported' }), a('scheduled-analyze', 3.16, { cost_source: 'reported' }), a('hand-stage', 0.2)]
    expect(normalizeCosts(attempts)).toEqual({ source: 'reported', attempts })
  })
})
