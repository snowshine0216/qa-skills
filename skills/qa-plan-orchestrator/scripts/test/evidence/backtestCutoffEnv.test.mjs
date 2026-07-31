import { describe, expect, it } from 'vitest'
import {
  resolveBacktestSwitches,
  nextBacktestStamp,
  resolveBacktestMode,
  backtestStampContradictsEnv,
  isBacktestRun,
} from '../../lib/evidence/backtestCutoffEnv.mjs'

describe('resolveBacktestSwitches', () => {
  it('is off with an empty environment — a normal run must not opt in by accident', () => {
    const switches = resolveBacktestSwitches({})
    expect(switches.asOf).toBeNull()
    expect(switches.excludeDefects).toBe(false)
    expect(switches.enabled).toBe(false)
    expect(switches.error).toBeNull()
  })

  it('reads FQPO_AS_OF and FQPO_EXCLUDE_DEFECTS independently', () => {
    expect(resolveBacktestSwitches({ FQPO_AS_OF: '2026-07-19' })).toMatchObject({
      asOf: '2026-07-19',
      excludeDefects: false,
      enabled: true,
    })
    expect(resolveBacktestSwitches({ FQPO_EXCLUDE_DEFECTS: '1' })).toMatchObject({
      asOf: null,
      excludeDefects: true,
      enabled: true,
    })
  })

  it('reports a malformed cutoff as an error rather than degrading to off', () => {
    const switches = resolveBacktestSwitches({ FQPO_AS_OF: 'last tuesday' })
    expect(switches.error).toMatch(/as-of/i)
    // Still reported as enabled: the operator asked for a backtest and got a
    // typo. Silently running a NORMAL run under a backtest command line is the
    // outcome that produces a contaminated baseline nobody notices.
    expect(switches.enabled).toBe(true)
  })

  it('treats any FQPO_EXCLUDE_DEFECTS value other than 1 as off', () => {
    for (const value of ['0', 'true', 'yes', '']) {
      expect(resolveBacktestSwitches({ FQPO_EXCLUDE_DEFECTS: value }).excludeDefects).toBe(false)
    }
  })
})

describe('the sticky stamp', () => {
  it('seeds task.backtest from live env on the first phase that asks', () => {
    expect(nextBacktestStamp({}, { FQPO_AS_OF: '2026-07-19' }))
      .toEqual({ as_of: '2026-07-19', exclude_defects: false })
  })

  it('seeds an explicit off stamp so a later resume cannot turn the mode ON mid-run', () => {
    expect(nextBacktestStamp({}, {})).toEqual({ as_of: null, exclude_defects: false })
  })

  it('an existing stamp wins unconditionally, whatever the environment now says', () => {
    const task = { backtest: { as_of: '2026-07-19', exclude_defects: false } }
    expect(nextBacktestStamp(task, { FQPO_AS_OF: '2026-08-01', FQPO_EXCLUDE_DEFECTS: '1' }))
      .toEqual({ as_of: '2026-07-19', exclude_defects: false })
  })

  it('reads the mode back off the stamp, never off the environment', () => {
    expect(resolveBacktestMode({ backtest: { as_of: '2026-07-19', exclude_defects: false } }))
      .toMatchObject({ asOf: '2026-07-19', excludeDefects: false, enabled: true })
    expect(resolveBacktestMode({})).toMatchObject({ asOf: null, excludeDefects: false, enabled: false })
    expect(isBacktestRun({ backtest: { as_of: '2026-07-19' } })).toBe(true)
    expect(isBacktestRun({})).toBe(false)
  })

  it('flags a resume whose environment disagrees with the stamp', () => {
    const stamped = { backtest: { as_of: '2026-07-19', exclude_defects: false } }
    expect(backtestStampContradictsEnv(stamped, { FQPO_AS_OF: '2026-07-19' })).toBe(false)
    expect(backtestStampContradictsEnv(stamped, { FQPO_AS_OF: '2026-08-01' })).toBe(true)
    expect(backtestStampContradictsEnv(stamped, {})).toBe(true)
    expect(backtestStampContradictsEnv({}, { FQPO_AS_OF: '2026-07-19' })).toBe(false)
  })
})
