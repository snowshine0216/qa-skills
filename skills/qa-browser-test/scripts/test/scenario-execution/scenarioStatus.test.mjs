import { describe, it, expect } from 'vitest'
import {
  SCENARIO_RESULT_STATUSES,
  isValidScenarioStatus,
  resolveScenarioStatus,
} from '../../lib/scenario-execution/scenarioStatus.mjs'

describe('scenarioStatus — legal enum', () => {
  it('exposes the pass/fail/blocked/unsupported result enum', () => {
    expect(SCENARIO_RESULT_STATUSES).toEqual(['pass', 'fail', 'blocked', 'unsupported'])
  })

  it('isValidScenarioStatus accepts only the legal enum', () => {
    expect(isValidScenarioStatus('pass')).toBe(true)
    expect(isValidScenarioStatus('fail')).toBe(true)
    expect(isValidScenarioStatus('blocked')).toBe(true)
    expect(isValidScenarioStatus('unsupported')).toBe(true)
    expect(isValidScenarioStatus('error')).toBe(false)
    expect(isValidScenarioStatus('degraded')).toBe(false)
    expect(isValidScenarioStatus(undefined)).toBe(false)
    expect(isValidScenarioStatus(null)).toBe(false)
    expect(isValidScenarioStatus('')).toBe(false)
  })

  // `deferred` is an approved TRIM — an operator decision recorded through a run.sh verb,
  // never an executor verdict. Admitting it here would let a subagent trim its own assigned
  // work, which is exactly what the pass-bias guard exists to prevent.
  it('rejects deferred — it is operator-only, not an executor result', () => {
    expect(isValidScenarioStatus('deferred')).toBe(false)
    expect(resolveScenarioStatus('deferred').status).toBe('blocked')
  })
})

describe('resolveScenarioStatus', () => {
  it('passes a legal status through unchanged with no reason', () => {
    expect(resolveScenarioStatus('pass')).toEqual({ status: 'pass', reason: null })
    expect(resolveScenarioStatus('fail')).toEqual({ status: 'fail', reason: null })
    expect(resolveScenarioStatus('blocked')).toEqual({ status: 'blocked', reason: null })
    expect(resolveScenarioStatus('unsupported')).toEqual({ status: 'unsupported', reason: null })
  })

  it('resolves a missing status to blocked with a reason (never pass)', () => {
    const r = resolveScenarioStatus(undefined)
    expect(r.status).toBe('blocked')
    expect(r.reason).toMatch(/missing/i)
    expect(resolveScenarioStatus(null).status).toBe('blocked')
    expect(resolveScenarioStatus('').status).toBe('blocked')
  })

  it('resolves an off-enum status to blocked and preserves the original value', () => {
    const r = resolveScenarioStatus('error')
    expect(r.status).toBe('blocked')
    expect(r.reason).toContain('error')
    expect(resolveScenarioStatus('pass ').status).toBe('blocked') // trailing space is off-enum
  })
})
