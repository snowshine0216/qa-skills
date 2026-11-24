import { describe, expect, it } from 'vitest'
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { readRelease } from '../../../lib/readers/delivery/featuresRead.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { baseWorld, defectWorld, fakeRun } from './fakeJira.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const OWNERS = ['5c6689ca27daf22edc5dc5be', '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40']

const read = async (world, { release = '26.12', tested = ['BCIN-6386'] } = {}) => {
  const calls = []
  const client = createInvoker({ scriptPath: 'unused', run: fakeRun(world, calls) })
  return { out: await readRelease(client.invoke, { release, owners: OWNERS, readAt: READ_AT, tested: new Set(tested) }), calls }
}

const byKey = (rows) => Object.fromEntries(rows.map((r) => [r.facts.key, r]))

describe('readRelease: population search + changelog + family → delivery-feature rows', () => {
  it('fixture search plus changelog give one valid row per feature and an ok receipt', async () => {
    const { out } = await read(baseWorld())
    expect(out.rows.map((r) => r.id)).toEqual(['delivery-feature:26.12:BCIN-6000', 'delivery-feature:26.12:BCIN-6001', 'delivery-feature:26.12:BCIN-6386'])
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    expect(out.receipt).toMatchObject({ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 3, error: null, warnings: [] })
    const rows = byKey(out.rows)
    expect(rows['BCIN-6000'].facts).toMatchObject({ kind: 'feature', familyKeys: ['BCIN-6000', 'BCIN-6100', 'BCIN-6101', 'BCIN-6150'], aiTested: false, firstDoneOrValidated: '2026-10-20T10:00:00.000Z' })
    expect(rows['BCIN-6386'].facts).toMatchObject({ kind: 'er-story', familyKeys: ['BCIN-6386'], aiTested: true })
    expect(rows['BCIN-6001'].facts).toMatchObject({ transitions: [{ from: 'To Do', to: 'In Progress', at: '2026-09-15T14:00:00.000Z' }], firstDoneOrValidated: null })
  })

  it('pages the changelog by startAt and asks the population fields', async () => {
    const { calls } = await read(baseWorld())
    expect(calls.filter((c) => c[0] === 'changelog' && c[1] === 'BCIN-6000').map((c) => c[2])).toEqual(['0', '2'])
    const population = calls.find((c) => c[0] === 'search' && c[1].startsWith('issuetype = Feature'))
    expect(population[2]).toBe('summary,status,issuetype,assignee,customfield_10520,customfield_10422,customfield_10041,created,project')
    expect(calls.filter((c) => c[0] === 'search' && c[1].startsWith('parent in')).map((c) => c[1])).toEqual([
      'parent in (BCIN-6000, BCIN-6001, BCIN-6386) ORDER BY key ASC',
      'parent in (BCIN-6100, BCIN-6101) ORDER BY key ASC',
    ])
  })

  it('a failed changelog makes the receipt partial; that row has transitions null and a reason', async () => {
    const { out } = await read(baseWorld({ fail: { 'changelog:BCIN-6001': 'NETWORK' } }))
    expect(out.receipt).toMatchObject({ status: 'partial', itemsRead: 3, warnings: [{ code: 'CHANGELOG_FAILED', key: 'BCIN-6001', error: 'NETWORK' }] })
    expect(byKey(out.rows)['BCIN-6001'].facts).toMatchObject({ transitions: null, transitionsReason: 'CHANGELOG_UNREADABLE', firstInProgress: null })
    expect(byKey(out.rows)['BCIN-6000'].facts.transitions).toHaveLength(4)
  })

  it('a failed population search is an error receipt with no rows (never a throw)', async () => {
    const { out } = await read(baseWorld({ fail: { 'stories:26.12': 'AUTH' } }))
    expect(out.rows).toEqual([])
    expect(out.receipt).toMatchObject({ sourceId: 'delivery@26.12', status: 'error', error: 'AUTH', itemsRead: 0 })
  })

  it('a failed family search keeps the rows (feature key only) and is partial', async () => {
    const { out } = await read(baseWorld({ fail: { family: 'HTTP' } }))
    expect(out.receipt.status).toBe('partial')
    expect(byKey(out.rows)['BCIN-6000'].facts.familyKeys).toEqual(['BCIN-6000'])
  })

  it('a release with no population is ok with zero rows and asks no family or changelog', async () => {
    const { out, calls } = await read(baseWorld(), { release: '27.1' })
    expect(out.receipt).toMatchObject({ sourceId: 'delivery@27.1', status: 'ok', itemsRead: 0 })
    expect(calls.map((c) => c[0])).toEqual(['search', 'search'])
  })
})

describe('readRelease: the defects of the families → delivery-defect rows', () => {
  const withDefects = defectWorld
  const defectRows = (out) => out.rows.filter((r) => r.lane === 'delivery-defect')

  it('golden BCIN-6386: 14 linked defects; family defects join by parent; BCIN-6170 joins two features', async () => {
    const { out } = await read(withDefects())
    const rows = defectRows(out)
    expect(rows.filter((r) => r.facts.featureKey === 'BCIN-6386').map((r) => r.facts.joinedBy)).toEqual(Array(14).fill('link'))
    expect(rows.filter((r) => r.facts.featureKey === 'BCIN-6000').map((r) => [r.facts.key, r.facts.joinedBy])).toEqual([
      ['BCIN-6150', 'parent'], ['BCIN-6160', 'parent'], ['BCIN-6170', 'parent'], ['BCIN-6180', 'parent'],
    ])
    expect(rows.filter((r) => r.facts.featureKey === 'BCIN-6001').map((r) => [r.facts.key, r.facts.joinedBy])).toEqual([['BCIN-6170', 'link']])
    expect(rows.every((r) => validateRow(r).ok && r.source.kind === 'delivery-jira@26.12')).toBe(true)
    expect(out.receipt).toMatchObject({ status: 'ok', itemsRead: 3 + 19, warnings: [] })
    expect(out.notes).toMatchObject({ defects: 18, defectRows: 19, joinedBy: { parent: 4, link: 15 } })
  })

  it('searches Defects by parent over every family key (chunked) and by link once per feature key', async () => {
    const { calls } = await read(withDefects())
    const jqls = calls.filter((c) => c[0] === 'search' && c[1].startsWith('issuetype = Defect')).map((c) => c[1])
    expect(jqls).toEqual([
      'issuetype = Defect AND parent in (BCIN-6000, BCIN-6001, BCIN-6100, BCIN-6101, BCIN-6150, BCIN-6160, BCIN-6170, BCIN-6180, BCIN-6386) ORDER BY key ASC',
      'issuetype = Defect AND issue in linkedIssues(BCIN-6000) ORDER BY key ASC',
      'issuetype = Defect AND issue in linkedIssues(BCIN-6001) ORDER BY key ASC',
      'issuetype = Defect AND issue in linkedIssues(BCIN-6386) ORDER BY key ASC',
      // T6: then the release's one customer search (customers.test.mjs), from the earliest first In Progress, never before the cutoff (M2).
      'issuetype = Defect AND ("Affected Customers" is not EMPTY OR labels = ai-escaped) AND created >= "2026-10-01" AND project in (BCIN) ORDER BY key ASC',
    ])
    expect(calls.find((c) => c[1].startsWith('issuetype = Defect'))[2]).toBe('status,resolution,resolutiondate,created,labels,parent,issuelinks,customfield_10040,customfield_10355,summary,assignee,project')
  })

  it('a failed defect search keeps the feature rows, makes the receipt partial with a warning, and never throws', async () => {
    const { out } = await read(withDefects({ fail: { defects: 'HTTP' } }))
    expect(out.rows.filter((r) => r.lane === 'delivery-feature')).toHaveLength(3)
    expect(defectRows(out)).toEqual([])
    expect(out.receipt.status).toBe('partial')
    expect(out.receipt.warnings).toContainEqual({ code: 'SEARCH_FAILED', search: 'defects-parent', error: 'HTTP' })
  })
})
