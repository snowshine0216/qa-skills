// The profile's jira-cli custom fields of `run.sh file` (handoff.jira custom + buildNumber), pure: named by jira-cli
// name, mapped to field id + datatype through the operator's jira-cli config, serialized per datatype.
import { describe, expect, it } from 'vitest'
import { buildNumberError, customEntries, customFieldValues, libraryVersionOf } from '../../lib/file/customFields.mjs'

const kaseWith = (libraryVersion) => ({ caseId: 'c1', server: { libraryVersion, iServerVersion: { unresolved: 'x' } } })
const RESOLVED = kaseWith({ value: '11.6.1200.01647', source: 'console:L9' })
const FIELDS = { project: 'BCIN', custom: { regression: 'Yes', release: '26.12' }, buildNumber: 'build-number' }
const CONFIG = [
  { name: 'Regression', key: 'customfield_10040', datatype: 'option' },
  { name: 'Build Number', key: 'customfield_10044', datatype: 'string' },
  { name: 'Story Points', key: 'customfield_10016', datatype: 'number' },
  { name: 'Due Day', key: 'customfield_10900', datatype: 'date' },
  { name: 'Release', key: 'customfield_10422', datatype: 'version' },
]

describe('libraryVersionOf: the resolved dotted Library build, else null', () => {
  it.each([
    [RESOLVED, '11.6.1200.01647'],
    [kaseWith({ unresolved: 'no Library version line in the console' }), null],
    [kaseWith({ value: '11.6 ; x=y', source: 'console:L9' }), null],
    [kaseWith({ value: '', source: 'console:L9' }), null],
    [{ caseId: 'c1' }, null],
  ])('%j → %s', (kase, expected) => expect(libraryVersionOf(kase)).toBe(expected))
})

describe('customEntries: [name, value] per configured entry, names sorted, the build number last', () => {
  it('custom entries in name order, then the build number field', () => {
    expect(customEntries(FIELDS, '11.6.1200.01647')).toEqual([['regression', 'Yes'], ['release', '26.12'], ['build-number', '11.6.1200.01647']])
    expect(customEntries({ custom: { zeta: '1', alpha: '2' }, buildNumber: null }, null)).toEqual([['alpha', '2'], ['zeta', '1']])
  })

  it('no custom and no build number field: no entries; a build number field without a version adds nothing', () => {
    expect(customEntries({ custom: {}, buildNumber: null }, '11.6')).toEqual([])
    expect(customEntries({}, null)).toEqual([])
    expect(customEntries({ custom: { regression: 'Yes' }, buildNumber: 'build-number' }, null)).toEqual([['regression', 'Yes']])
  })
})

describe('customFieldValues: field id → value serialized per datatype', () => {
  it('option → { value }, version → { name }, string → string, number → number', () => {
    const entries = [['regression', 'Yes'], ['release', '26.12'], ['build-number', '11.6.1200.01647'], ['story-points', '3']]
    expect(customFieldValues(entries, CONFIG)).toEqual({
      ok: true,
      values: {
        customfield_10040: { value: 'Yes' },
        customfield_10422: { name: '26.12' },
        customfield_10044: '11.6.1200.01647',
        customfield_10016: 3,
      },
    })
  })

  it('no entries: no values (the config is not needed)', () => {
    expect(customFieldValues([], [])).toEqual({ ok: true, values: {} })
  })

  it('an unknown name, an unsupported datatype or a non-number refuses, naming the field', () => {
    const out = customFieldValues([['regresion', 'Yes'], ['due-day', '2026-12-01'], ['story-points', 'three'], ['release', '26.12']], CONFIG)
    expect(out).toEqual({
      ok: false,
      errors: [
        'handoff.jira custom field regresion: no such custom field in the jira-cli config (issue.fields.custom)',
        'handoff.jira custom field due-day (customfield_10900): datatype date is not supported (option, version, string, number)',
        'handoff.jira custom field story-points (customfield_10016): three is not a number',
      ],
    })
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
