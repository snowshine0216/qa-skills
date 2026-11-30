// A rebuild never replaces measured values with unknown ones (owner dry-run 2026-11-30: a rebuild after a
// session transcript was deleted would have turned $370 of known qa-test-run cost into 'unavailable').
import { describe, expect, it } from 'vitest'
import { lossErrors } from '../noLoss.mjs'

const rec = (over = {}) => ({ model: 'claude-opus-5-5', llm_cost_usd: 12.5, llm_cost_source: 'transcript', ...over })

describe('lossErrors', () => {
  it('is [] for a first write, an equal or better record, or a changed but known cost', () => {
    expect(lossErrors(null, rec())).toEqual([])
    expect(lossErrors(rec(), rec({ llm_cost_usd: 13 }))).toEqual([])
    expect(lossErrors(rec({ llm_cost_usd: null, llm_cost_source: 'unavailable', model: 'unknown' }), rec())).toEqual([])
  })

  it('refuses a known cost becoming unavailable', () => {
    expect(lossErrors(rec(), rec({ llm_cost_usd: null, llm_cost_source: 'unavailable' }))).toEqual([
      'llm_cost_usd: would replace a known cost (12.5) with unavailable',
    ])
  })

  it('refuses a named model becoming unknown, none or no-llm', () => {
    expect(lossErrors(rec(), rec({ model: 'unknown' }))).toEqual(['model: would replace claude-opus-5-5 with unknown'])
    expect(lossErrors(rec(), rec({ model: 'none' }))).toHaveLength(1)
    expect(lossErrors(rec({ model: 'none' }), rec({ model: 'unknown' }))).toEqual([])
  })
})
