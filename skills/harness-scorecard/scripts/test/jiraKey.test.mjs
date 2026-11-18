import { describe, expect, it } from 'vitest'
import { JIRA_KEY, firstJiraKey, isJiraKey } from '../lib/jiraKey.mjs'

describe('isJiraKey', () => {
  it.each(['BCIN-1', 'BCIN-10864', 'AB-12', 'CGWS_2-7'])('%j is a Jira key', (s) => {
    expect(isJiraKey(s)).toBe(true)
    expect(JIRA_KEY.test(s)).toBe(true)
  })

  it.each([
    ['I-03', 'a one-letter project (issue id)'], ['B-01', 'a blocker id'], ['X-01', 'an exclusion id'],
    ['TC-05', 'a test case id'], ['DC-1', 'a defect-candidate id'], ['bcin-1', 'lower case'],
    [' BCIN-1', 'surrounding space'], ['BCIN-', 'no number'], ['BCIN-1a', 'trailing text'], ['', 'empty'],
    [null, 'null'], [undefined, 'undefined'], [12, 'a number'],
  ])('%j is not (%s)', (s) => expect(isJiraKey(s)).toBe(false))
})

describe('firstJiraKey', () => {
  it.each([
    ['BCIN-10816 (filed 2026-11-16)', 'BCIN-10816'],
    ['[BCIN-10526](https://example.invalid/browse/BCIN-10526)', 'BCIN-10526'],
    ['not filed (see I-03)', null], ['TC-05, DC-1 then BCIN-7', 'BCIN-7'], ['B-01', null],
    ['', null], [null, null], [undefined, null], ['pending', null],
  ])('%j → %j', (text, key) => expect(firstJiraKey(text)).toBe(key))
})
