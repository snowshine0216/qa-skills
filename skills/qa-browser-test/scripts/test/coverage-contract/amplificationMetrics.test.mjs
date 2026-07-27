// Dedicated unit coverage for checkAmplificationGates' waiver path
// (plan-constraints "Execution contract, scheduling, and run accounting").
// computeAmplificationMetrics + the happy/violating gate paths are already
// covered indirectly from executionContractV3.test.mjs via real
// view/journal fixtures; this file exercises checkAmplificationGates
// directly against realistic metrics objects so the waiver contract is
// pinned without needing the full v3 execution-view machinery.
import { describe, it, expect } from 'vitest'
import {
  AMPLIFICATION_GATE_IDS,
  checkAmplificationGates,
} from '../../lib/coverage-contract/amplificationMetrics.mjs'

// Representative of the real BCIN-8194 run: 4 P1 fixture blocks out of its
// P0/P1 units → p0p1FixtureBlockRate in the 0.1-0.3 range.
const CLEAN_METRICS = Object.freeze({
  initialAmplification: 1.2,
  realizedAmplification: 1.4,
  p0p1FixtureBlockRate: 0,
  totalFixtureBlockRate: 0,
})

const P0P1_BLOCKED_METRICS = Object.freeze({
  initialAmplification: 1.2,
  realizedAmplification: 1.4,
  p0p1FixtureBlockRate: 0.2,
  totalFixtureBlockRate: 0.03,
})

const DOUBLE_VIOLATION_METRICS = Object.freeze({
  initialAmplification: 1.2,
  realizedAmplification: 2.5, // also exceeds realizedMax (2.0)
  p0p1FixtureBlockRate: 0.2,
  totalFixtureBlockRate: 0.03,
})

describe('AMPLIFICATION_GATE_IDS', () => {
  it('is the stable, greppable set of gate ids', () => {
    expect(AMPLIFICATION_GATE_IDS).toEqual({
      INITIAL_AMPLIFICATION: 'initial_amplification',
      REALIZED_AMPLIFICATION: 'realized_amplification',
      P0P1_FIXTURE_BLOCK: 'p0p1_fixture_block',
      TOTAL_FIXTURE_BLOCK: 'total_fixture_block',
    })
  })

  it('is frozen', () => {
    expect(Object.isFrozen(AMPLIFICATION_GATE_IDS)).toBe(true)
  })
})

describe('checkAmplificationGates — no waiver (byte-identical to today)', () => {
  it('case 1: no violations → ok:true, failures:[], waived:[]', () => {
    const result = checkAmplificationGates(CLEAN_METRICS)
    expect(result).toEqual({ ok: true, failures: [], waived: [] })
  })

  it('case 2: p0/p1 fixture-block rate > 0 → ok:false, existing message present, waived:[]', () => {
    const result = checkAmplificationGates(P0P1_BLOCKED_METRICS)
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('P0/P1 fixture-block rate 20.0% must be exactly 0%')
    expect(result.waived).toEqual([])
  })
})

describe('checkAmplificationGates — waiver path', () => {
  it('case 3: array-of-strings waiver for the violating gate → ok:true, failures:[], waived:[gate]', () => {
    const result = checkAmplificationGates(P0P1_BLOCKED_METRICS, ['p0p1_fixture_block'])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.waived).toEqual(['p0p1_fixture_block'])
  })

  it('case 4: waiving one violating gate does not suppress another violating gate', () => {
    const result = checkAmplificationGates(DOUBLE_VIOLATION_METRICS, ['p0p1_fixture_block'])
    expect(result.ok).toBe(false)
    expect(result.failures).toEqual([
      `realized amplification ${DOUBLE_VIOLATION_METRICS.realizedAmplification.toFixed(3)} exceeds 2`,
    ])
    expect(result.waived).toEqual(['p0p1_fixture_block'])
  })

  it('case 5: waiving a gate that is passing is inert — waived:[] and ok unchanged', () => {
    const result = checkAmplificationGates(CLEAN_METRICS, ['p0p1_fixture_block'])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.waived).toEqual([])
  })

  it('case 6: unknown gate id in the waiver behaves like no waiver at all', () => {
    const withUnknownWaiver = checkAmplificationGates(P0P1_BLOCKED_METRICS, ['not_a_real_gate'])
    const withNoWaiver = checkAmplificationGates(P0P1_BLOCKED_METRICS)
    expect(withUnknownWaiver).toEqual(withNoWaiver)
  })

  it('case 7: object-form waiver [{gate, reason, approved_by}] behaves like the string form', () => {
    const result = checkAmplificationGates(P0P1_BLOCKED_METRICS, [
      { gate: 'p0p1_fixture_block', reason: 'no Android client on host', approved_by: 'qa-lead' },
    ])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.waived).toEqual(['p0p1_fixture_block'])
  })

  it('case 8: Set-form waiver behaves like the string form', () => {
    const result = checkAmplificationGates(P0P1_BLOCKED_METRICS, new Set(['p0p1_fixture_block']))
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.waived).toEqual(['p0p1_fixture_block'])
  })
})

describe('checkAmplificationGates — purity', () => {
  it('case 9: never mutates the metrics object or the waiver array passed in', () => {
    const metrics = { ...DOUBLE_VIOLATION_METRICS }
    const pristineMetrics = { ...metrics }
    const waivers = [{ gate: 'p0p1_fixture_block', reason: 'no Android client', approved_by: 'qa-lead' }]
    const pristineWaivers = JSON.parse(JSON.stringify(waivers))

    checkAmplificationGates(metrics, waivers)

    expect(metrics).toEqual(pristineMetrics)
    expect(waivers).toEqual(pristineWaivers)
  })
})
