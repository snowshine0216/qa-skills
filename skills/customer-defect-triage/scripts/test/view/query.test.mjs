import { describe, expect, it } from 'vitest'
import { filterRows, projectKey } from '../../lib/view/query.mjs'

const eveningUs = {
  issueKey: 'BCIN-1',
  updatedAt: '2026-08-17T20:00:00.000-0400',
}

describe('projectKey', () => {
  it('prefers key over name on project objects', () => {
    expect(projectKey({ project: { key: 'BCIN', name: 'BI-Integrations CTC' } })).toBe('BCIN')
    expect(projectKey({ project: { name: 'BI-Integrations CTC' } })).toBe('BI-Integrations CTC')
    expect(projectKey({ project: 'BCIN' })).toBe('BCIN')
  })
})

describe('filterRows', () => {
  it('matches project objects by key, not display name', () => {
    const rows = [
      { issueKey: 'BCIN-1', project: { key: 'BCIN', name: 'BI-Integrations CTC' } },
      { issueKey: 'BCFR-1', project: { key: 'BCFR', name: 'BI-Framework CTC' } },
    ]
    expect(filterRows(rows, { project: 'BCIN' }).map((row) => row.issueKey)).toEqual(['BCIN-1'])
    expect(filterRows(rows, { project: 'BI-Integrations CTC' })).toEqual([])
  })

  it('matches last-update on the Asia/Shanghai calendar day', () => {
    expect(filterRows([eveningUs], { updated: '2026-08-18' })).toEqual([eveningUs])
    expect(filterRows([eveningUs], { updated: '2026-08-17' })).toEqual([])
  })

  it('matches a Zulu timestamp on the same Shanghai day', () => {
    const row = { issueKey: 'BCIN-1', updatedAt: '2026-08-17T16:30:00.000Z' }
    expect(filterRows([row], { updated: '2026-08-18' })).toEqual([row])
  })

  it('keeps the row when no last-update filter is set', () => {
    expect(filterRows([eveningUs], {})).toEqual([eveningUs])
  })

  it('rejects empty or invalid timestamps when a date is selected', () => {
    expect(filterRows([{ issueKey: 'A' }], { updated: '2026-08-18' })).toEqual([])
    expect(filterRows([{ issueKey: 'B', updatedAt: 'not-a-date' }], { updated: '2026-08-18' })).toEqual([])
  })
})
