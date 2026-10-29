import { describe, expect, it } from 'vitest'
import { computeGoldenMetrics } from '../lib/goldenMetrics.mjs'

describe('computeGoldenMetrics', () => {
  it('scores obligation coverage, traceability, extras, and duplicates', () => {
    const obligations = [
      { obligation_id: 'O-1', priority: 'P0' },
      { obligation_id: 'O-2', priority: 'P1' },
    ]
    const scenarios = [
      { scenario_id: 'S-1', obligation_ids: ['O-1'], evidence_refs: ['source:a'], normalized_text: 'one' },
      { scenario_id: 'S-2', obligation_ids: ['O-2'], evidence_refs: ['source:b'], normalized_text: 'two' },
    ]
    expect(computeGoldenMetrics(obligations, scenarios)).toMatchObject({
      p0_p1_recall: 1, overall_recall: 1, precision: 1, f1: 1,
      unsupported_scenario_rate: 0, duplicate_rate: 0, evidence_traceability_rate: 1,
    })
  })
})
