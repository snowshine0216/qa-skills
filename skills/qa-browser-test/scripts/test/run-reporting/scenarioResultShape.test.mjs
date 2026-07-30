// Improvement #6 (BCIN-8194 run 20260728T100433Z-e4466533, issue #473).
//
// Stage 8 crashed 31ms into its first attempt with
// `TypeError: (r.observations || []).map is not a function` — a hand-written seed result
// whose `observations` was a string. The message names neither the unit nor the expected
// shape, so the run lost ~15 minutes to reopening the stage and re-dispatching the
// summarizer subagent before a usable final_report.md existed.
//
// `|| []` guards the ABSENT case and nothing else: a present-but-wrong type sails through
// it and blows up one line later. These tests pin the named, attributable failure instead.
import { describe, it, expect } from 'vitest'
import {
  scenarioResultProblems, assertScenarioResultShape,
} from '../../lib/run-reporting/scenarioResultShape.mjs'

const ok = { scenario_id: 'campaign_00000001:master', status: 'pass', observations: ['saw it'] }

describe('scenarioResultProblems', () => {
  it('passes a well-formed result', () => {
    expect(scenarioResultProblems(ok)).toEqual([])
  })

  it('passes a sparse result — every array field is optional', () => {
    expect(scenarioResultProblems({ scenario_id: 'x', status: 'blocked' })).toEqual([])
  })

  it('names the field, the expected type and the actual type', () => {
    const problems = scenarioResultProblems({ ...ok, observations: 'saw it' })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/`observations` must be an array, got string/)
  })

  it('catches every array-shaped field the report builders spread or map', () => {
    for (const field of ['observations', 'lessons', 'errors', 'check_results', 'steps']) {
      expect(scenarioResultProblems({ ...ok, [field]: 'nope' })).toHaveLength(1)
    }
  })

  it('reports EVERY problem at once, not just the first', () => {
    const problems = scenarioResultProblems({ ...ok, observations: 'a', lessons: 3 })
    expect(problems).toHaveLength(2)
  })

  it('rejects a non-object outright rather than reading fields off it', () => {
    expect(scenarioResultProblems(null)[0]).toMatch(/must be a JSON object/)
    expect(scenarioResultProblems([])[0]).toMatch(/must be a JSON object/)
    expect(scenarioResultProblems('{}')[0]).toMatch(/must be a JSON object/)
  })

  it('does not object to a null field — absent and explicitly-null read the same', () => {
    expect(scenarioResultProblems({ ...ok, observations: null })).toEqual([])
  })
})

describe('assertScenarioResultShape', () => {
  it('is a no-op on a valid result and returns it for chaining', () => {
    expect(assertScenarioResultShape(ok, 'campaign_00000001:master')).toBe(ok)
  })

  it('throws an error naming the unit AND the file, so the operator can open it', () => {
    expect(() => assertScenarioResultShape({ ...ok, observations: 'x' }, 'campaign_00000001:master'))
      .toThrow(/scenarios\/campaign_00000001:master\/result\.json/)
  })

  it('carries a machine-readable code, like the other fail-closed boundaries', () => {
    try {
      assertScenarioResultShape({ ...ok, observations: 'x' }, 'u1')
      throw new Error('should have thrown')
    } catch (error) {
      expect(error.code).toBe('SCENARIO_RESULT_MALFORMED')
    }
  })

  it('reproduces the exact BCIN-8194 crash as a diagnosable message', () => {
    // The real seed: `observations` written as prose instead of a list.
    const seed = {
      scenario_id: 'campaign_ed186046:master',
      status: 'blocked',
      observations: 'No second below-26.08 server build is available on this host.',
    }
    expect(() => assertScenarioResultShape(seed, 'campaign_ed186046:master'))
      .toThrow(/`observations` must be an array, got string/)
  })
})

// `verification` is mapped over by the report builder exactly as `observations` is,
// so a hand-authored seed writing it as prose has to be caught HERE — where the file
// it came from is still known — rather than one line later inside a formatter.
describe('assertScenarioResultShape — verification', () => {
  it('accepts an absent verification field (every run already on disk)', () => {
    expect(() => assertScenarioResultShape({ scenario_id: 'a', status: 'pass' }, 'a')).not.toThrow()
  })

  it('accepts a verification array', () => {
    const result = { scenario_id: 'a', status: 'pass', verification: [{ step: 's', method: 'dom_probe' }] }
    expect(assertScenarioResultShape(result, 'a')).toBe(result)
  })

  it('names the file and the field when verification is prose', () => {
    expect(() => assertScenarioResultShape({ scenario_id: 'a', verification: 'I checked it' }, 'campaign_a:master'))
      .toThrow(/campaign_a:master\/result\.json is malformed.*verification.*must be an array, got string/)
  })
})
