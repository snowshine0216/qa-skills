import { describe, expect, it } from 'vitest'
import { extractExplicitJiraKeys } from '../../lib/evidence/explicitJiraKeys.mjs'

describe('extractExplicitJiraKeys', () => {
  it('keeps explicit Jira URLs and keys while rejecting ACs, versions, and run-id fragments', () => {
    const requestText = `
Feature: BCIN-8194
Review https://microstrategy.atlassian.net/browse/BCIN-9107 and Jira BCDS-3814.
Supporting issue: BCDA-10608; also inspect BCIN-7815.
Acceptance criteria AC-12 and TC-4 target version 11.6.0800.00197.
Reuse /runs/20260717T011413Z-6d796d22/context/figma_frames.
`

    expect(extractExplicitJiraKeys(requestText, { featureId: 'BCIN-8194' })).toEqual([
      'BCIN-9107', 'BCDS-3814', 'BCDA-10608', 'BCIN-7815',
    ])
  })

  it('deduplicates case-insensitively in first-seen order', () => {
    expect(extractExplicitJiraKeys('BCIN-1, bcin-1, https://x.atlassian.net/browse/BCIN-2')).toEqual([
      'BCIN-1', 'BCIN-2',
    ])
  })
})
