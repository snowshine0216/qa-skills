import { describe, expect, it } from 'vitest'
import { featureIssueKey, planPackageName, runPackageName, timeStamp } from '../names.mjs'

describe('timeStamp', () => {
  it('is local YYYYMMDD-HHMM', () => {
    expect(timeStamp(new Date(2026, 10, 6, 9, 5))).toBe('20261106-0905')
  })
})

describe('package names', () => {
  it('a plan package names the key, the event and the time', () => {
    expect(planPackageName({ key: 'BCIN-1140', event: 'frozen', at: new Date(2026, 10, 26, 10, 12) }))
      .toBe('BCIN-1140-qa-plan-frozen-20261126-1012.zip')
  })
  it('a run package names the key and the run id', () => {
    expect(runPackageName({ key: 'BCIN-1140', runId: '20261126-1100' })).toBe('BCIN-1140-qa-run-20261126-1100.zip')
  })
})

describe('featureIssueKey', () => {
  it('prefers the key in the plan header Jira field', () => {
    expect(featureIssueKey({ header: { jira: 'https://x.atlassian.net/browse/BCIN-77' }, folder: 'BCIN-1140' })).toBe('BCIN-77')
  })
  it('falls back to the base key of the folder name', () => {
    expect(featureIssueKey({ header: { jira: '<KEY>' }, folder: 'BCIN-1140-web' })).toBe('BCIN-1140')
    expect(featureIssueKey({ folder: 'BCIN-1140' })).toBe('BCIN-1140')
  })
  it('is null when neither names a key', () => {
    expect(featureIssueKey({ header: {}, folder: 'scratch' })).toBeNull()
  })
})
