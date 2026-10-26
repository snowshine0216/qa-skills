import { expect, it } from 'vitest'
import { buildNoProgressView, noProgressLink } from '../../lib/view/noProgress.mjs'
import { createNoProgressSnapshot } from '../../lib/snapshot/schema.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'
import { parseTriageQuery } from '../../lib/view/query.mjs'
import { projection, row, OWNER } from '../snapshot/fixtures.mjs'

const YATONG = LIVE_ACCOUNT_IDS.yatong
const snapshotOf = () => createNoProgressSnapshot({ projection: projection([
  ...Array.from({ length: 27 }, (_, n) => row(`BCVE-${n + 1}`, { labels: ['yatong_Q3', 'yatong_Q4', 'yaoli_Q1'] })),
  row('BCVE-99', { labels: ['unknown_Q3'] }),
]) })

it('groups overlapping processor cohorts and exports exact matching unique sets beyond the visible page', () => {
  const snapshot = snapshotOf()
  const view = buildNoProgressView(snapshot, { groupBy: 'processor', processorQe: YATONG, page: '2' })
  expect(view).toMatchObject({ groupBy: 'processor', processorEvidenceAvailable: true,
    totalCount: 28, matchingCount: 28, jqlExport: { count: 28 } })
  expect(view.groups.map((g) => [g.groupId, g.count]).toSorted()).toEqual(
    [[OWNER, 27], [YATONG, 27], ['unlabelled', 1]].toSorted())
  const selected = view.groups.find((g) => g.expanded)
  expect(selected).toMatchObject({ processorQe: YATONG, groupId: YATONG, count: 27,
    matchingCount: 27, pages: 2, page: 2, jqlExport: { count: 27 } })
  expect(selected.rows).toHaveLength(2)
  expect(selected.jqlExport.jql).toContain('"BCVE-1"')
  expect(selected.jqlExport.jql).toContain('"BCVE-27"')
  expect(selected.href).toContain('groupBy=processor')
  expect(selected.href).toContain(`processorQe=${YATONG}`)
  const filtered = buildNoProgressView(snapshot, { groupBy: 'processor', processorQe: YATONG, q: 'BCVE-27' })
  expect(filtered).toMatchObject({ matchingCount: 1, jqlExport: { count: 1, jql: 'key in ("BCVE-27")' } })
  expect(filtered.groups.find((g) => g.expanded).jqlExport).toEqual(filtered.jqlExport)
})

it('retains assignee defaults, root export population and empty export behavior', () => {
  const snapshot = snapshotOf()
  const view = buildNoProgressView(snapshot, { responsibleQe: OWNER })
  expect(view).toMatchObject({ groupBy: 'assignee', matchingCount: 28, jqlExport: { count: 28 } })
  expect(view.groups[0]).toMatchObject({ groupId: OWNER, responsibleQe: OWNER, expanded: true, count: 28 })
  expect(buildNoProgressView(snapshot, { q: 'absent' }).jqlExport).toEqual({ count: 0, jql: '', jiraUrl: null })
  expect(buildNoProgressView(createNoProgressSnapshot({ projection: projection([]) }), { groupBy: 'processor' }))
    .toMatchObject({ processorEvidenceAvailable: true, groups: [], jqlExport: { count: 0, jql: '', jiraUrl: null } })
})

it('does not invent an unlabelled cohort for missing historical metadata and exposes a latest route', () => {
  const current = snapshotOf()
  const old = { ...current, rows: current.rows.map(({ labelProcessors, ...item }) => item) }
  const view = buildNoProgressView(old, { groupBy: 'processor', processorQe: 'unlabelled', q: 'Fixture' })
  expect(view).toMatchObject({ processorEvidenceAvailable: false, groups: [], rows: [], totalCount: 28,
    jqlExport: { count: 28 } })
  const latest = new URL(view.latestSnapshotHref, 'http://localhost')
  expect(latest.searchParams.get('snapshot')).toBeNull()
  expect(latest.searchParams.get('groupBy')).toBe('processor')
  expect(latest.searchParams.get('q')).toBe('Fixture')
  const partial = { ...current, rows: [current.rows[0], old.rows[1]] }
  expect(buildNoProgressView(partial, { groupBy: 'processor' }).groups).toEqual([])
})

it('parses processor filters and builds links without changing legacy assignee navigation', () => {
  const filters = parseTriageQuery(new URLSearchParams(`view=no-progress&groupBy=processor&processorQe=${YATONG}`))
  expect(filters).toMatchObject({ groupBy: 'processor', processorQe: YATONG })
  expect(noProgressLink({ groupBy: 'processor', processorQe: YATONG, q: 'a & b', page: 2 }))
    .toBe(`/?view=no-progress&groupBy=processor&processorQe=${YATONG}&q=a+%26+b&page=2`)
  expect(buildNoProgressView(snapshotOf(), { groupBy: 'other', processorQe: YATONG }).groupBy).toBe('assignee')
})
