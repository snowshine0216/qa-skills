import { describe, it, expect } from 'vitest'
import { defineAdapter, listStages, retryableStageIds } from '../adapter.mjs'

const minimal = () => ({
  name: 'x', version: '1.0.0',
  stages: [
    { id: 's1', retryable: true, maxRounds: 3 },
    { id: 's2', retryable: false, maxRounds: 1 },
  ],
  loadCase: async () => {},
  runStage: async () => ({ stageId: 's1', round: 1, ok: true, durationMs: 0, guardrails: [] }),
  guardrails: {},
  judges: {},
  gates: {},
})

describe('defineAdapter', () => {
  it('returns the spec when valid', () => {
    const a = defineAdapter(minimal())
    expect(a.name).toBe('x')
  })

  it('throws on invalid spec with a useful message', () => {
    const spec = minimal()
    delete spec.name
    expect(() => defineAdapter(spec)).toThrow(/name/)
  })

  it('defaults stages[].retryable to true when absent', () => {
    const spec = minimal()
    spec.stages = [{ id: 's1', maxRounds: 1 }]
    const a = defineAdapter(spec)
    expect(a.stages[0].retryable).toBe(true)
  })

  it('defaults stages[].maxRounds to 1 when absent', () => {
    const spec = minimal()
    spec.stages = [{ id: 's1' }]
    const a = defineAdapter(spec)
    expect(a.stages[0].maxRounds).toBe(1)
  })

  it('clamps invalid maxRounds (0, negative, non-integer) to 1', () => {
    const spec = minimal()
    spec.stages = [{ id: 's1', maxRounds: 0 }, { id: 's2', maxRounds: -3 }, { id: 's3', maxRounds: 1.7 }]
    const a = defineAdapter(spec)
    expect(a.stages[0].maxRounds).toBe(1)
    expect(a.stages[1].maxRounds).toBe(1)
    expect(a.stages[2].maxRounds).toBe(1)
  })
})

describe('listStages / retryableStageIds', () => {
  it('returns all stage ids in order', () => {
    const a = defineAdapter(minimal())
    expect(listStages(a)).toEqual(['s1', 's2'])
  })

  it('returns only retryable stage ids', () => {
    const a = defineAdapter(minimal())
    expect(retryableStageIds(a)).toEqual(['s1'])
  })
})
