// usageStepOf: one record step priced from usage entries (the shape of ownCost stepOf).
import { describe, expect, it } from 'vitest'
import { costRow } from '../../run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../run-trace/metrics/rateAuthority.mjs'
import { usageStepOf } from '../usageStep.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const entry = (s, input, output = 0, model = 'claude-opus-5-5') => ({ ts: T(s), model, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })

describe('usageStepOf', () => {
  it('prices the entries, sums tokens and active seconds, and keeps the wall time', () => {
    const entries = [entry('10:00:00', 1000, 100), entry('10:01:00', 500)]
    const step = usageStepOf({ name: 'coordinator', group: 'agent', entries, activeLists: [[{ ts: T('10:00:00'), ms: 1500 }], [{ ts: T('10:01:00'), ms: 2000 }]], wallSeconds: 60 })
    expect(step).toEqual({
      name: 'coordinator', group: 'agent', llm_cost_usd: costRow(entries, LLM_RATE_AUTHORITY).usd, tokens: 1600,
      ai_seconds: 4, wall_seconds: 60, machine_seconds: null,
    })
  })

  it('has unknown AI time when any interval list is unknown, and no wall time by default', () => {
    const step = usageStepOf({ name: 's', group: 'subagent', entries: [], activeLists: [[], null] })
    expect(step).toMatchObject({ llm_cost_usd: 0, tokens: 0, ai_seconds: null, wall_seconds: null })
  })

  it('leaves the cost null for an unpriced model (unknown is never 0)', () => {
    expect(usageStepOf({ name: 's', group: 'agent', entries: [entry('10:00:00', 1, 0, 'mystery')], activeLists: [] }).llm_cost_usd).toBeNull()
  })
})
