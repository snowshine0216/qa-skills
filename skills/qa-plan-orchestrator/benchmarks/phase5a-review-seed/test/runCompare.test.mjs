import { describe, expect, it } from 'vitest'
import { createExperimentState, experimentComplete } from '../lib/experimentState.mjs'
import { executionsForCompare } from '../run.mjs'
import { compareExperiment, verifyExitGates } from '../lib/comparison.mjs'

describe('run.mjs compare wiring', () => {
  it('maps completed schedule rows into compareExperiment inputs', () => {
    const state = createExperimentState({
      experimentId: 'exp',
      fixtures: [
        { id: 'fix-a', fixture_digest: 'a', path: '/a' },
        { id: 'fix-b', fixture_digest: 'b', path: '/b' },
      ],
      counterbalance: { 1: ['control', 'treatment'], 2: ['treatment', 'control'] },
      digests: { code: 'c', agent: 'a', model: 'm', runtime: 'r', evaluator: 'e' },
      createId: (() => { let i = 0; return () => `id-${++i}` })(),
    })
    state.schedule = state.schedule.map((row) => ({
      ...row,
      status: 'complete',
      tokens_total: row.arm === 'control' ? 1000 : 700,
      wall_time_ms: row.arm === 'control' ? 1000 : 700,
      token_measurement_complete: true,
      quality: { deterministic_ok: true, grader: { actionability: 5, citation: 5 } },
    }))
    expect(experimentComplete(state)).toBe(true)
    const report = compareExperiment(executionsForCompare(state))
    expect(verifyExitGates(report).ok).toBe(true)
  })
})
