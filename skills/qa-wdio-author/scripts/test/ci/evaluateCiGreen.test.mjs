import { describe, it, expect } from 'vitest'
import { evaluateCiGreen } from '../../lib/ci/evaluateCiGreen.mjs'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { statusReceipt } from './fixtures/canned.mjs'

describe('evaluateCiGreen', () => {
  it('is green on SUCCESS plus ParametersAction identity and empty tcList', () => {
    expect(evaluateCiGreen(statusReceipt())).toMatchObject({
      green: true,
      terminal: true,
    })
  })

  it('treats missing tcList as empty and whitespace-only as empty', () => {
    expect(evaluateCiGreen(statusReceipt({ omitTcList: true })).green).toBe(true)
    expect(evaluateCiGreen(statusReceipt({ tcList: '   ' })).green).toBe(true)
  })

  it('is not green when tcList is non-empty', () => {
    const verdict = evaluateCiGreen(statusReceipt({ tcList: 'BCED-5250_01' }))
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toMatch(/tcList/)
  })

  it('is not green on UNSTABLE even with matching identity', () => {
    const verdict = evaluateCiGreen(statusReceipt({ result: 'UNSTABLE' }))
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toMatch(/UNSTABLE/)
  })

  it('is not terminal while still building', () => {
    const verdict = evaluateCiGreen(statusReceipt({ building: true, result: null }))
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(false)
  })

  it('is CI-red on SUCCESS with the wrong ConfigFile', () => {
    const verdict = evaluateCiGreen(statusReceipt({ configFile: 'CustomApp.config.xml' }))
    expect(verdict.green).toBe(false)
    expect(verdict.terminal).toBe(true)
    expect(verdict.reason).toContain('CustomApp.config.xml')
  })

  it('requires ParametersAction Branch to be the WDIO branch', () => {
    const verdict = evaluateCiGreen(statusReceipt({ branch: 'm2021' }))
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain(WDIO_BRANCH)
  })
})
