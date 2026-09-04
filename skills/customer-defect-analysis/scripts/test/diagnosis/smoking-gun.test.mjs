import { describe, expect, it } from 'vitest'
import { renderCodePathFindings, validateSmokingGun } from '../../lib/diagnosis/smoking-gun.mjs'

function locatedRecord(overrides = {}) {
  return {
    status: 'located',
    repository: 'ssf',
    path: 'ssf.js',
    symbol: 'write_date',
    locator: 'analysis/ssf-write-date-case-115.txt',
    liveInput: 'rv=0.006246217131634',
    observedOutput: '00:08:00',
    expectedOutput: '00:09:00',
    seNextCheck: 'Unit format rv=0.006246217131634 mask hh:mm:ss and expect 00:09:00.',
    evidence: ['analysis/ssf-write-date-case-115.txt', 'analysis/ssf-live-format.json'],
    ...overrides,
  }
}

function unresolvedRecord(overrides = {}) {
  return {
    status: 'unresolved',
    nextLookup: 'Which source file formats the live duration serial with mask hh:mm:ss?',
    evidence: ['analysis/code-notes.md'],
    ...overrides,
  }
}

describe('validateSmokingGun', () => {
  it('accepts a located record with captured snippet, live I/O, and SE next check', () => {
    expect(validateSmokingGun(locatedRecord())).toEqual({ valid: true, errors: [] })
  })

  it('accepts an unresolved record with a next-lookup question and does not require located fields', () => {
    expect(validateSmokingGun(unresolvedRecord())).toEqual({ valid: true, errors: [] })
  })

  it.each([
    null,
    undefined,
    'located',
    ['located'],
  ])('rejects a non-object record %s', (record) => {
    expect(validateSmokingGun(record)).toEqual({
      valid: false,
      errors: ['smoking-gun record must be an object'],
    })
  })

  it('rejects a missing status', () => {
    const { status: _status, ...record } = locatedRecord()
    expect(validateSmokingGun(record).errors).toEqual(['status is required'])
  })

  it('rejects a status other than located or unresolved', () => {
    expect(validateSmokingGun(locatedRecord({ status: 'candidate' })).errors)
      .toEqual(['status must be located or unresolved'])
  })

  it('rejects absolute paths, live checkout paths, and Git URLs as locator', () => {
    expect(validateSmokingGun(locatedRecord({
      path: '/Users/xuyin/Documents/Repository/ssf/ssf.js',
      locator: 'https://github.com/org/ssf/blob/main/ssf.js',
    })).errors).toEqual(expect.arrayContaining([
      'path must be a relative in-repo path',
      'locator must be a run-root evidence locator',
    ]))
    expect(validateSmokingGun(locatedRecord({
      locator: '~/Documents/Repository/ssf/ssf.js',
    })).errors).toContain('locator must be a run-root evidence locator')
    expect(validateSmokingGun(locatedRecord({
      locator: 'git@github.com:org/ssf.git',
    })).errors).toContain('locator must be a run-root evidence locator')
  })

  it('rejects an unsafe repository basename and a path that escapes the repo', () => {
    expect(validateSmokingGun(locatedRecord({ repository: 'ssf/lib' })).errors)
      .toContain('repository must be a safe basename')
    expect(validateSmokingGun(locatedRecord({ path: '../ssf.js' })).errors)
      .toContain('path must be a relative in-repo path')
  })

  it('rejects located records missing snippet, live I/O, next check, or evidence', () => {
    expect(validateSmokingGun(locatedRecord({
      symbol: 'ssf',
      liveInput: 'caused wrap',
      seNextCheck: 'short',
      evidence: ['unknown'],
    })).errors).toEqual(expect.arrayContaining([
      'symbol must be substantive text',
      'liveInput must be substantive text without causal vocabulary',
      'seNextCheck must be at least 24 characters without causal vocabulary',
      'evidence must be a nonempty array of evidence locators',
    ]))
  })

  it('rejects an unresolved record without a question-shaped next lookup', () => {
    expect(validateSmokingGun(unresolvedRecord({
      nextLookup: 'Look at the clone next.',
    })).errors).toContain('nextLookup must be a question of at least 24 characters')
  })
})

describe('renderCodePathFindings', () => {
  it('renders a located record as the exact Code-path findings projection', () => {
    expect(renderCodePathFindings(locatedRecord())).toBe([
      '**Status:** located',
      '**Repository:** ssf',
      '**Path:** ssf.js',
      '**Symbol:** write_date',
      '**Locator:** `analysis/ssf-write-date-case-115.txt`',
      '**Live input:** rv=0.006246217131634',
      '**Observed output:** 00:08:00',
      '**Expected output:** 00:09:00',
      '**SE next check:** Unit format rv=0.006246217131634 mask hh:mm:ss and expect 00:09:00.',
      '**Evidence:** `analysis/ssf-write-date-case-115.txt`, `analysis/ssf-live-format.json`',
    ].join('\n'))
  })

  it('renders an unresolved record as status, next lookup, and evidence', () => {
    expect(renderCodePathFindings(unresolvedRecord())).toBe([
      '**Status:** unresolved',
      '**Next lookup:** Which source file formats the live duration serial with mask hh:mm:ss?',
      '**Evidence:** `analysis/code-notes.md`',
    ].join('\n'))
  })

  it('throws when asked to render an invalid record', () => {
    expect(() => renderCodePathFindings(null)).toThrow(/Cannot render invalid smoking-gun record/)
  })
})
