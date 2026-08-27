import { describe, it, expect } from 'vitest'
import { evaluateCiGreen } from '../../lib/ci/evaluateCiGreen.mjs'
import { SQL_VIEW_IDENTITY, statusReceipt } from './fixtures/canned.mjs'

const IDENTITY = { head: SQL_VIEW_IDENTITY.head, configFile: SQL_VIEW_IDENTITY.configFile }

describe('evaluateCiGreen', () => {
  it('is green on SUCCESS plus ParametersAction identity and empty tcList', () => {
    expect(evaluateCiGreen(statusReceipt({ identity: SQL_VIEW_IDENTITY }), IDENTITY)).toMatchObject({
      green: true,
      terminal: true,
    })
  })

  it('treats missing tcList as empty and whitespace-only as empty', () => {
    expect(evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, omitTcList: true }),
      IDENTITY,
    ).green).toBe(true)
    expect(evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, tcList: '   ' }),
      IDENTITY,
    ).green).toBe(true)
  })

  it('is not green when tcList is non-empty', () => {
    const verdict = evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, tcList: 'TC81200_1' }),
      IDENTITY,
    )
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toMatch(/tcList/)
  })

  it('is not green on UNSTABLE even with matching identity', () => {
    const verdict = evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, result: 'UNSTABLE' }),
      IDENTITY,
    )
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toMatch(/UNSTABLE/)
  })

  it('is not terminal while still building', () => {
    const verdict = evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, building: true, result: null }),
      IDENTITY,
    )
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(false)
  })

  it('is CI-red on SUCCESS with the wrong ConfigFile', () => {
    const verdict = evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, configFile: 'CustomApp.config.xml' }),
      IDENTITY,
    )
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toContain('CustomApp.config.xml')
  })

  it('requires ParametersAction Branch to be the contract trigger head', () => {
    const verdict = evaluateCiGreen(
      statusReceipt({ identity: SQL_VIEW_IDENTITY, branch: SQL_VIEW_IDENTITY.storedBranch }),
      IDENTITY,
    )
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain(IDENTITY.head)
  })

  it('is not green on SUCCESS when identity.head or identity.configFile is blank', () => {
    const success = { building: false, result: 'SUCCESS', actions: [] }
    const missingHead = evaluateCiGreen(success, { configFile: IDENTITY.configFile })
    expect(missingHead).toMatchObject({ green: false, terminal: true })
    expect(missingHead.reason).toMatch(/head/i)
    const missingFile = evaluateCiGreen(success, { head: IDENTITY.head })
    expect(missingFile).toMatchObject({ green: false, terminal: true })
    expect(missingFile.reason).toMatch(/configFile/i)
    const blankBoth = evaluateCiGreen(success, { head: '  ', configFile: '' })
    expect(blankBoth).toMatchObject({ green: false, terminal: true })
  })

  it('does not treat missing ParametersAction as a match for a blank identity', () => {
    const verdict = evaluateCiGreen(
      { building: false, result: 'SUCCESS', actions: [] },
      {},
    )
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
  })
})
