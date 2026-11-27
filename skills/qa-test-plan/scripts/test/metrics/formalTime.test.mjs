// TLA+ and PBT machine time per plan round (SPEC-plan-run-metrics Assumptions 3–4).
import { describe, expect, it } from 'vitest'
import { featureKeyOf, machineByRound } from '../../lib/metrics/formalTime.mjs'

const at = (minute, second = 0) =>
  `2026-11-24T10:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.000Z`

const rounds = [
  { n: 1, start: null, end: at(4) },
  { n: 2, start: at(4), end: at(8) },
  { n: 3, start: at(8), end: at(15) },
]
const ZERO = { model_run_seconds: 0, coverage_seconds: 0, pbt_seconds: 0, pbt_runs: 0 }

describe('featureKeyOf', () => {
  it('reads the Jira key prefix of a plan folder', () => {
    expect(featureKeyOf('BCIN-6386-formal')).toBe('BCIN-6386')
    expect(featureKeyOf('BCIN-1140-android')).toBe('BCIN-1140')
    expect(featureKeyOf('BCIN-6386')).toBe('BCIN-6386')
    expect(featureKeyOf('A2-7')).toBe('A2-7')
  })

  it('returns null when the folder has no key prefix', () => {
    expect(featureKeyOf('my-plan')).toBeNull()
    expect(featureKeyOf('bcin-6386')).toBeNull()
    expect(featureKeyOf('')).toBeNull()
    expect(featureKeyOf(null)).toBeNull()
  })
})

describe('machineByRound', () => {
  it('gives every closed round zeros when nothing ran', () => {
    expect(machineByRound({ rounds, tlcRuns: [], coverage: null, pbtRuns: [], featureKey: 'BCIN-6386' }))
      .toEqual({ 1: ZERO, 2: ZERO, 3: ZERO })
  })

  it('sums rounded TLC wallMs by startedAt and coverage wallMs by at', () => {
    const tlcRuns = [
      { startedAt: at(2), wallMs: 1400 },
      { startedAt: at(4), wallMs: 2600 },
      { startedAt: at(5), wallMs: 42_400 },
    ]
    const result = machineByRound({ rounds, tlcRuns, coverage: { at: at(6), wallMs: 3000 }, pbtRuns: [], featureKey: 'BCIN-6386' })
    expect(result[1]).toEqual({ ...ZERO, model_run_seconds: 4 })
    expect(result[2]).toEqual({ ...ZERO, model_run_seconds: 42, coverage_seconds: 3 })
    expect(result[3]).toEqual(ZERO)
  })

  it('attributes a PBT run only to the round of the same feature key', () => {
    const pbtRuns = [
      { featureKey: 'BCIN-6386', startedAt: at(6), wallMs: 90_000 },
      { featureKey: 'BCIN-6386', startedAt: at(7), wallMs: 10_400 },
      { featureKey: null, startedAt: at(6), wallMs: 5000 },
      { featureKey: 'BCIN-9999', startedAt: at(6), wallMs: 5000 },
    ]
    const result = machineByRound({ rounds, tlcRuns: [], coverage: null, pbtRuns, featureKey: 'BCIN-6386' })
    expect(result[2]).toEqual({ ...ZERO, pbt_seconds: 100, pbt_runs: 2 })
  })

  it('never attributes a surface PBT run, even for a folder with no key', () => {
    const pbtRuns = [{ featureKey: null, startedAt: at(6), wallMs: 5000 }]
    const result = machineByRound({ rounds, tlcRuns: [], coverage: null, pbtRuns, featureKey: null })
    expect(result[2]).toEqual(ZERO)
  })

  it('skips runs after the last closed round and runs with invalid wallMs', () => {
    const tlcRuns = [{ startedAt: at(20), wallMs: 9000 }, { startedAt: at(5), wallMs: -1 }, { startedAt: at(5) }]
    const pbtRuns = [
      { featureKey: 'BCIN-6386', startedAt: at(20), wallMs: 9000 },
      { featureKey: 'BCIN-6386', startedAt: at(6), wallMs: 'slow' },
    ]
    const coverage = { at: at(30), wallMs: 4000 }
    expect(machineByRound({ rounds, tlcRuns, coverage, pbtRuns, featureKey: 'BCIN-6386' })).toEqual({ 1: ZERO, 2: ZERO, 3: ZERO })
  })

  it('does not mutate its inputs', () => {
    const tlcRuns = Object.freeze([Object.freeze({ startedAt: at(5), wallMs: 1000 })])
    expect(() => machineByRound({ rounds: Object.freeze([...rounds]), tlcRuns, coverage: null, pbtRuns: [], featureKey: null })).not.toThrow()
  })
})
