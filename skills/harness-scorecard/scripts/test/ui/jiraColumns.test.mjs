// The Jira display columns every defect and feature table shows (SPEC-nft-authentic §4.8). Pure.
import { describe, expect, it } from 'vitest'
import { defectColumns, featureColumns } from '../../lib/ui/jiraColumns.mjs'

const defect = (facts, project = 'BCIN') => ({ id: 'defect:BCIN-1', lane: 'defect', project, facts })

describe('defectColumns', () => {
  it('summary, project, release (the fix versions as a list), assignee and labels', () => {
    expect(defectColumns(defect({ summary: 'Export <fails>', fixVersions: ['26.04', '26.10'], assignee: 'Ann Lee', labels: ['ai-discovered', 'web'] })))
      .toEqual({ summary: 'Export <fails>', project: 'BCIN', release: ['26.04', '26.10'], assignee: 'Ann Lee', labels: ['ai-discovered', 'web'] })
  })
  it('Unassigned only when Jira says the assignee is null on an existing row', () => {
    expect(defectColumns(defect({ assignee: null })).assignee).toBe('Unassigned')
  })
  it('a row read before the display fields: no summary, no release, assignee unknown, no labels', () => {
    expect(defectColumns(defect({}))).toEqual({ summary: null, project: 'BCIN', release: [], assignee: null, labels: [] })
  })
  it('no row at all (a verify row whose defect is not in the ledger) is null-safe and never Unassigned', () => {
    expect(defectColumns(undefined)).toEqual({ summary: null, project: null, release: [], assignee: null, labels: [] })
  })
  it('never hands out the stored fixVersions array itself', () => {
    const fixVersions = ['26.04']
    const columns = defectColumns(defect({ fixVersions }))
    expect(columns.release).toEqual(fixVersions)
    expect(columns.release).not.toBe(fixVersions)
  })
})

describe('featureColumns', () => {
  it('reads the feature lane row, with its status', () => {
    const row = { id: 'feature:BCIN-9416', lane: 'feature', project: 'BCIN', facts: { key: 'BCIN-9416', summary: 'Report export', assignee: null, fixVersions: ['26.04'], status: 'In Progress', labels: ['web'], project: 'BCIN' } }
    expect(featureColumns('BCIN-9416', row)).toEqual({ summary: 'Report export', project: 'BCIN', release: ['26.04'], assignee: 'Unassigned', status: 'In Progress', labels: ['web'] })
  })
  it('a feature row without the assignee field leaves it unknown, not Unassigned', () => {
    const row = { id: 'feature:BCIN-1', lane: 'feature', project: 'BCIN', facts: { key: 'BCIN-1' } }
    expect(featureColumns('BCIN-1', row)).toMatchObject({ assignee: null, release: [] })
  })
  it('a feature with no feature row keeps its project from the key and leaves the rest unknown', () => {
    expect(featureColumns('BCVE-11350', undefined)).toEqual({ summary: null, project: 'BCVE', release: [], assignee: null, status: null, labels: [] })
    expect(featureColumns('(no feature key)', undefined).project).toBeNull()
  })
})
