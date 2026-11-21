// The profile's jira-cli custom fields of `run.sh file` (handoff.jira custom + buildNumber), pure.
import { describe, expect, it } from 'vitest'
import { buildNumberError, customFlags, libraryVersionOf } from '../../lib/file/customFields.mjs'

const kaseWith = (libraryVersion) => ({ caseId: 'c1', server: { libraryVersion, iServerVersion: { unresolved: 'x' } } })
const RESOLVED = kaseWith({ value: '11.6.1200.01647', source: 'console:L9' })
const FIELDS = { project: 'BCIN', custom: { regression: 'Yes', release: '26.12' }, buildNumber: 'build-number' }

describe('libraryVersionOf: the resolved dotted Library build, else null', () => {
  it.each([
    [RESOLVED, '11.6.1200.01647'],
    [kaseWith({ unresolved: 'no Library version line in the console' }), null],
    [kaseWith({ value: '11.6 ; x=y', source: 'console:L9' }), null],
    [kaseWith({ value: '', source: 'console:L9' }), null],
    [{ caseId: 'c1' }, null],
  ])('%j → %s', (kase, expected) => expect(libraryVersionOf(kase)).toBe(expected))
})

describe('customFlags: --custom key=value per configured entry, keys sorted, the build number last', () => {
  it('custom entries in key order, then the build number field', () => {
    expect(customFlags(FIELDS, '11.6.1200.01647')).toEqual([
      '--custom', 'regression=Yes', '--custom', 'release=26.12', '--custom', 'build-number=11.6.1200.01647',
    ])
    expect(customFlags({ custom: { zeta: '1', alpha: '2' }, buildNumber: null }, null)).toEqual(['--custom', 'alpha=2', '--custom', 'zeta=1'])
  })

  it('no custom and no build number field: no flags', () => {
    expect(customFlags({ custom: {}, buildNumber: null }, '11.6')).toEqual([])
    expect(customFlags({}, null)).toEqual([])
  })

  it('a build number field without a version adds nothing for it (the attempt refuses earlier)', () => {
    expect(customFlags({ custom: { regression: 'Yes' }, buildNumber: 'build-number' }, null)).toEqual(['--custom', 'regression=Yes'])
  })
})

describe('buildNumberError: a configured build number field needs the case Library build', () => {
  it('names the missing field when the version is unresolved', () => {
    const error = buildNumberError(FIELDS, kaseWith({ unresolved: 'no Library version line in the console' }))
    expect(error).toMatch(/server\.libraryVersion/)
    expect(error).toMatch(/build-number/)
  })

  it('no error when resolved, or when no build number field is configured', () => {
    expect(buildNumberError(FIELDS, RESOLVED)).toBeNull()
    expect(buildNumberError({ ...FIELDS, buildNumber: null }, kaseWith({ unresolved: 'x' }))).toBeNull()
  })
})
