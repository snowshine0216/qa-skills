import { describe, it, expect } from 'vitest'
import { getEvaluator, PHASE_EVALUATORS, EVALUATED_PHASES } from '../index.mjs'

describe('getEvaluator', () => {
  it('returns the evaluator for a known phaseId', () => {
    const fn = getEvaluator('phase3')
    expect(typeof fn).toBe('function')
  })

  it('returns the same function as PHASE_EVALUATORS[phaseId].evaluate', () => {
    expect(getEvaluator('phase4a')).toBe(PHASE_EVALUATORS.phase4a.evaluate)
  })

  it('returns evaluators for all 7 canonical phases', () => {
    const phases = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']
    for (const phaseId of phases) {
      expect(typeof getEvaluator(phaseId)).toBe('function')
    }
  })

  it('throws a clear error for an unknown phaseId', () => {
    expect(() => getEvaluator('phase99')).toThrow(/unknown phaseId.*phase99/i)
  })

  it('throws with the list of known phases in the error message', () => {
    expect(() => getEvaluator('phase4A')).toThrow(/phase3.*phase4a/i)
  })
})
