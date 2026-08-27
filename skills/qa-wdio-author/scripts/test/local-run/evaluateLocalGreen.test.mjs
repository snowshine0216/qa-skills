import { describe, it, expect } from 'vitest'
import { evaluateLocalGreen } from '../../lib/local-run/evaluateLocalGreen.mjs'

const CASE_IDS = ['TC81200_1', 'TC90000_1']
const TWO_OK = [
  '👉✅ [TC81200_1] SQL View',
  '👉✅ [TC90000_1] folder filter',
].join('\n')

describe('evaluateLocalGreen', () => {
  it('is green only when WDIO exits 0 and provided case ids have 👉✅', () => {
    expect(evaluateLocalGreen({ exitCode: 0, stdout: TWO_OK, caseIds: CASE_IDS })).toEqual({
      green: true,
      reason: 'local-green',
    })
  })

  it('is red when a provided case is missing 👉✅', () => {
    const stdout = '👉✅ [TC81200_1] SQL View'
    const verdict = evaluateLocalGreen({ exitCode: 0, stdout, caseIds: CASE_IDS })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain('[TC90000_1]')
  })

  it('is red when WDIO exits 1 even with 👉✅ for every case', () => {
    const verdict = evaluateLocalGreen({ exitCode: 1, stdout: TWO_OK, caseIds: CASE_IDS })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toMatch(/exited 1/)
  })

  it('is red when a listed TC is 👉🚫', () => {
    const stdout = TWO_OK.replace('👉✅ [TC90000_1]', '👉🚫 [TC90000_1]')
    const verdict = evaluateLocalGreen({ exitCode: 0, stdout, caseIds: CASE_IDS })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain('[TC90000_1]')
    expect(verdict.reason).toContain('👉🚫')
  })

  it('is red when a listed TC is Jasmine-skipped (pending / excluded / skipped)', () => {
    for (const word of ['pending', 'EXCLUDED', 'Skipped']) {
      const stdout = `${TWO_OK}\n[TC81200_1] ${word}`
      const verdict = evaluateLocalGreen({ exitCode: 0, stdout, caseIds: CASE_IDS })
      expect(verdict.green, word).toBe(false)
      expect(verdict.reason, word).toMatch(/Jasmine-skipped/i)
    }
  })

  it('is red when only one it() passed for multiple selected cases', () => {
    const verdict = evaluateLocalGreen({
      exitCode: 0,
      stdout: '👉✅ [TC81200_1] SQL View',
      caseIds: CASE_IDS,
    })
    expect(verdict.green).toBe(false)
  })

  it('is green on the harness specDone order 👉✅ [ID] title', () => {
    expect(evaluateLocalGreen({
      exitCode: 0,
      stdout: TWO_OK,
      caseIds: CASE_IDS,
    })).toEqual({
      green: true,
      reason: 'local-green',
    })
  })

  it('is red on harness 👉❌ / 👉🚫 even when WDIO exits 0', () => {
    const failed = TWO_OK.replace('👉✅ [TC90000_1]', '👉❌ [TC90000_1]')
    const excluded = TWO_OK.replace('👉✅ [TC90000_1]', '👉🚫 [TC90000_1]')
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: failed, caseIds: CASE_IDS,
    }).green).toBe(false)
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: excluded, caseIds: CASE_IDS,
    }).reason).toContain('👉🚫')
  })

  it('is red when caseIds is empty or missing even if WDIO exits 0', () => {
    const empty = evaluateLocalGreen({ exitCode: 0, stdout: TWO_OK, caseIds: [] })
    expect(empty.green).toBe(false)
    expect(empty.reason).toMatch(/no selected case ids/i)
    const missing = evaluateLocalGreen({ exitCode: 0, stdout: TWO_OK })
    expect(missing.green).toBe(false)
    expect(missing.reason).toMatch(/no selected case ids/i)
  })
})
