// delivery-defect rows (SPEC-feature-delivery §2 defect join, §4 lane): pure JQL, join and row shaping
// over the frozen 2026-11-24 defect shapes (fixtures/delivery/search-defects-26.12.json).
import { describe, expect, it } from 'vitest'
import { DEFECT_FIELDS, defectLinkJqls, defectParentJqls, defectRows, joinsOf } from '../../../lib/readers/delivery/defects.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { fixture } from './fakeJira.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const DEFECTS = fixture('search-defects-26.12').issues
const FEATURES = [
  { key: 'BCIN-6000', familyKeys: ['BCIN-6000', 'BCIN-6100', 'BCIN-6101', 'BCIN-6150', 'BCIN-6160', 'BCIN-6170', 'BCIN-6180'] },
  { key: 'BCIN-6001', familyKeys: ['BCIN-6001'] },
  { key: 'BCIN-6386', familyKeys: ['BCIN-6386'] },
]
const issue = (key) => DEFECTS.find((i) => i.key === key)
const rowsOf = (issues = DEFECTS) => defectRows({ issues, features: FEATURES, release: '26.12', readAt: READ_AT })

describe('defect JQL', () => {
  it('parent searches: Defects only, unique sorted keys, chunks of at most 50', () => {
    const keys = Array.from({ length: 51 }, (_, i) => `BCIN-${100 + i}`)
    const jqls = defectParentJqls([...keys, 'BCIN-100', 'not a key'])
    expect(jqls).toHaveLength(2)
    expect(jqls[0]).toMatch(/^issuetype = Defect AND parent in \(BCIN-100, BCIN-101, .*BCIN-149\) ORDER BY key ASC$/)
    expect(jqls[1]).toBe('issuetype = Defect AND parent in (BCIN-150) ORDER BY key ASC')
    expect(defectParentJqls([])).toEqual([])
  })

  it('link searches: one per feature key (linkedIssues takes one key); a bad key is never put into JQL', () => {
    expect(defectLinkJqls(['BCIN-6386', 'BCIN-6000', 'x) OR (1=1'])).toEqual([
      'issuetype = Defect AND issue in linkedIssues(BCIN-6000) ORDER BY key ASC',
      'issuetype = Defect AND issue in linkedIssues(BCIN-6386) ORDER BY key ASC',
    ])
  })

  it('asks the defect fields: status, resolution, dates, labels, parent, links, Regression, Affected Customers, summary, assignee, project', () => {
    expect(DEFECT_FIELDS.join(',')).toBe('status,resolution,resolutiondate,created,labels,parent,issuelinks,customfield_10040,customfield_10355,summary,assignee,project')
  })
})

describe('joinsOf: which features a defect joins', () => {
  it('a defect linked (Relates) to the ER story BCIN-6386 joins it by link', () => {
    expect(joinsOf(issue('BCIN-10864'), FEATURES)).toEqual([{ featureKey: 'BCIN-6386', joinedBy: 'link' }])
  })

  it('a child of a child Story, and a defect parented directly to the Feature, join by parent', () => {
    expect(joinsOf(issue('BCIN-6150'), FEATURES)).toEqual([{ featureKey: 'BCIN-6000', joinedBy: 'parent' }])
    expect(joinsOf(issue('BCIN-6160'), FEATURES)).toEqual([{ featureKey: 'BCIN-6000', joinedBy: 'parent' }])
  })

  it('a defect parented in one family and linked to another feature joins both', () => {
    expect(joinsOf(issue('BCIN-6170'), FEATURES)).toEqual([{ featureKey: 'BCIN-6000', joinedBy: 'parent' }, { featureKey: 'BCIN-6001', joinedBy: 'link' }])
  })

  it('a link to a family member (not the feature itself) joins by link; parent wins over link for one feature', () => {
    const linkedToStory = { key: 'BCIN-9001', fields: { issuelinks: [{ inwardIssue: { key: 'BCIN-6100' } }] } }
    expect(joinsOf(linkedToStory, FEATURES)).toEqual([{ featureKey: 'BCIN-6000', joinedBy: 'link' }])
    const both = { key: 'BCIN-9002', fields: { parent: { key: 'BCIN-6100' }, issuelinks: [{ outwardIssue: { key: 'BCIN-6000' } }] } }
    expect(joinsOf(both, FEATURES)).toEqual([{ featureKey: 'BCIN-6000', joinedBy: 'parent' }])
    expect(joinsOf({ key: 'BCIN-9003', fields: { issuelinks: [] } }, FEATURES)).toEqual([])
  })
})

describe('defectRows', () => {
  it('golden BCIN-6386: 14 linked defects, 6 Done and 8 Will Not Fix, all Found by new feature testing', () => {
    const rows = rowsOf().rows.filter((r) => r.facts.featureKey === 'BCIN-6386')
    expect(rows).toHaveLength(14)
    expect(rows.every((r) => r.facts.joinedBy === 'link')).toBe(true)
    expect(rows.filter((r) => r.facts.resolution === 'Done').map((r) => r.facts.key)).toEqual(['BCIN-10864', 'BCIN-10865', 'BCIN-10866', 'BCIN-10875', 'BCIN-10887', 'BCIN-10936'])
    expect(rows.filter((r) => r.facts.resolution === 'Will Not Fix')).toHaveLength(8)
    expect(new Set(rows.map((r) => r.facts.regression))).toEqual(new Set(['Found by new feature testing']))
  })

  it('a row: id with release, feature and defect, lane, created day, project, facts and a delivery-jira source', () => {
    const row = rowsOf().rows.find((r) => r.facts.key === 'BCIN-10864')
    expect(row).toMatchObject({
      id: 'delivery-defect:26.12:BCIN-6386:BCIN-10864', lane: 'delivery-defect', date: '2026-11-17', project: 'BCIN', view: null, job: null, model: null,
      source: { kind: 'delivery-jira@26.12', ref: 'jira:BCIN-10864', readAt: READ_AT },
    })
    expect(row.source.hash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(row.facts).toEqual({
      key: 'BCIN-10864', featureKey: 'BCIN-6386', release: '26.12', created: '2026-11-17T02:10:00.000-0500', resolutiondate: '2026-11-18T09:00:00.000-0500',
      resolution: 'Done', status: 'Done', regression: 'Found by new feature testing', labels: ['ai-discovered'], affectedCustomers: false,
      joinedBy: 'link', summary: '[Filter memory] defect 1 found in new feature testing', assignee: 'Dev One',
    })
    expect(validateRow(row).ok).toBe(true)
  })

  it('keeps only the tracked labels, Affected Customers as a boolean, and an unset Regression as null', () => {
    const facts = (key) => rowsOf().rows.find((r) => r.facts.key === key).facts
    expect(facts('BCIN-6150').labels).toEqual(['auto-fix-pr-opened', 'defect-fix-by-mstr-agent-coding'])
    expect(facts('BCIN-6180')).toMatchObject({ labels: ['ai-filed', 'auto-fix-claimed'], regression: null, resolution: 'Done' })
    expect(facts('BCIN-6160')).toMatchObject({ labels: ['ai-escaped'], affectedCustomers: true, resolution: null, resolutiondate: null, status: 'In Progress' })
  })

  it('a defect joining two features gives one row per feature, both ids carrying the feature', () => {
    expect(rowsOf().rows.filter((r) => r.facts.key === 'BCIN-6170').map((r) => [r.id, r.facts.joinedBy])).toEqual([
      ['delivery-defect:26.12:BCIN-6000:BCIN-6170', 'parent'], ['delivery-defect:26.12:BCIN-6001:BCIN-6170', 'link'],
    ])
  })

  it('the same defect from two searches is one row; a defect joining no feature gives none; a bad issue is quarantined', () => {
    const stray = { key: 'BCIN-9003', fields: { created: '2026-11-01T00:00:00.000Z', labels: [], issuelinks: [] } }
    const bad = { key: 'BCIN-9004', fields: { created: 'yesterday', parent: { key: 'BCIN-6000' } } }
    const out = rowsOf([issue('BCIN-10864'), issue('BCIN-10864'), stray, bad, { key: 'nope' }])
    expect(out.rows.map((r) => r.id)).toEqual(['delivery-defect:26.12:BCIN-6386:BCIN-10864'])
    expect(out.quarantine).toEqual([{ ref: 'jira:BCIN-9004', reason: 'BAD_CREATED', detail: null }, { ref: 'jira:nope', reason: 'BAD_KEY', detail: null }])
  })

  it('never mutates its input', () => {
    const issues = structuredClone(DEFECTS)
    rowsOf(issues)
    expect(issues).toEqual(DEFECTS)
  })
})
