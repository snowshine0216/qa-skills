import { describe, it, expect } from 'vitest'
import { isIssueKey, runFolderName, isVerifyRunDir, VERIFY_OUTPUT } from '../../lib/verify/runDir.mjs'

describe('isIssueKey', () => {
  it('accepts project-number keys', () => {
    expect(isIssueKey('BCVE-11686')).toBe(true)
    expect(isIssueKey('B2C-1')).toBe(true)
  })
  it('rejects lower case, missing number, traversal and non-strings', () => {
    for (const bad of ['bcve-1', 'BCVE', 'B-1', 'BCVE-1/..', '../BCVE-1', 'BCVE-1a', '', undefined, 7]) {
      expect(isIssueKey(bad)).toBe(false)
    }
  })
})

describe('runFolderName', () => {
  const now = new Date('2026-11-21T09:05:59.999Z')

  it('names the run <KEY>/<yyyymmddThhmmZ>-<runtime> in UTC', () => {
    expect(runFolderName({ key: 'BCVE-11686', now, runtime: 'claude' })).toBe('BCVE-11686/20261121T0905Z-claude')
  })
  it('uses UTC, not the local clock', () => {
    const late = new Date('2026-12-31T23:59:00.000-05:00')
    expect(runFolderName({ key: 'A1-2', now: late, runtime: 'codex' })).toBe('A1-2/20270101T0459Z-codex')
  })
  it('throws on an invalid key', () => {
    expect(() => runFolderName({ key: 'bad', now, runtime: 'claude' })).toThrow(/key/)
  })
  it('throws on a runtime that could escape the folder', () => {
    expect(() => runFolderName({ key: 'BCVE-1', now, runtime: '../x' })).toThrow(/runtime/)
  })
  it('throws on an invalid date', () => {
    expect(() => runFolderName({ key: 'BCVE-1', now: new Date('nope'), runtime: 'claude' })).toThrow(/now/)
  })
})

describe('isVerifyRunDir', () => {
  it('accepts a folder below output/defect-verify/', () => {
    expect(isVerifyRunDir('/m/output/defect-verify/BCVE-1/20261121T0905Z-claude')).toBe(true)
    expect(isVerifyRunDir('/m/output/defect-verify/BCVE-1')).toBe(true)
  })
  it('rejects the root itself, other skills and relative paths', () => {
    expect(isVerifyRunDir('/m/output/defect-verify')).toBe(false)
    expect(isVerifyRunDir('/m/output/defect-verify/')).toBe(false)
    expect(isVerifyRunDir('/m/output/rtt-verify/BCVE-1/x')).toBe(false)
    expect(isVerifyRunDir('output/defect-verify/BCVE-1/x')).toBe(false)
    expect(isVerifyRunDir('/m/output/defect-verify/../etc')).toBe(false)
    expect(isVerifyRunDir(undefined)).toBe(false)
  })
  it('exposes the output segments', () => {
    expect(VERIFY_OUTPUT).toEqual(['output', 'defect-verify'])
  })
})
