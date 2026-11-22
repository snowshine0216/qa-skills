import { describe, expect, it } from 'vitest'
import { extractJiraKeys } from '../../../lib/readers/shared/jiraKeys.mjs'

describe('extractJiraKeys', () => {
  it('finds issue keys, ignores TC-case suffixes and non-issue tokens', () => {
    const text = 'Filed BCIN-10526 and BCDA-12032; see BCIN-6468_01 case. UTC-8, ISO-8601, SHA-256, UTF-8, TC-01. Dup of BCIN-10526.'
    expect(extractJiraKeys(text)).toEqual(['BCDA-12032', 'BCIN-10526'])
  })
})
