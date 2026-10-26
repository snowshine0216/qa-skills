import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'
import { createNoProgressSnapshot } from '../../../lib/snapshot/schema.mjs'
import { LIVE_ACCOUNT_IDS } from '../../../lib/owner/liveRoster.mjs'
import { projection, row, OWNER } from '../../snapshot/fixtures.mjs'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'

const snapshotOf = () => createNoProgressSnapshot({ projection: projection(
  Array.from({ length: 57 }, (_, n) => row(`BCVE-${n + 1}`, {
    labels: ['yatong_Q1', 'yaoli_Q2'], summary: `Fixture ${n + 1} <img src=x>`,
  }))) })
const render = (snapshot, filters = {}) => {
  const view = buildNoProgressView(snapshot, filters)
  const document = new JSDOM(renderNoProgressGroups(view, { view: 'no-progress', ...filters })).window.document
  return { view, document }
}
const visibleKeys = (document) => [...document.querySelectorAll('.table-wrap [data-issue-key]')]
  .filter((node) => !node.closest('[hidden], details:not([open])')).map((node) => node.textContent)

it.each(['assignee', 'processor'])('immediately shows all 57 unique retained details in %s mode', (groupBy) => {
  const snapshot = snapshotOf()
  const before = JSON.stringify(snapshot)
  const { view, document } = render(snapshot, { groupBy, page: '2' })
  expect(view.allMatchingRows).toEqual(snapshot.rows)
  expect(visibleKeys(document)).toEqual([...snapshot.rows, ...snapshot.rows].map((item) => item.issueKey))
  expect(document.querySelectorAll('.issue-table')).toHaveLength(2)
  expect(document.querySelectorAll('.table-wrap .label-token')).toHaveLength(228)
  expect(JSON.stringify(snapshot)).toBe(before)
})

it('deduplicates the root population without combining overlapping group pages', () => {
  const snapshot = snapshotOf()
  const { view, document } = render({ ...snapshot, rows: [...snapshot.rows, snapshot.rows[0]] }, { groupBy: 'processor' })
  expect(view.allMatchingRows).toHaveLength(57)
  expect(new Set(visibleKeys(document)).size).toBe(57)
  expect(visibleKeys(document)).toHaveLength(114)
})

it('keeps confirmed QE, assignee, exact labels, issue link, dates and escaped summary together', () => {
  const { document } = render(snapshotOf(), { groupBy: 'processor', q: 'Fixture 57' })
  expect(visibleKeys(document)).toEqual(['BCVE-57', 'BCVE-57'])
  const detail = document.querySelector('.issue-table tbody tr')
  expect(detail.textContent).toContain('yaoli')
  expect(detail.querySelector('.assignee').textContent).toBe('yaoli')
  expect(detail.textContent).toContain('yatong_Q1')
  expect(detail.textContent).toContain('yaoli_Q2')
  expect(detail.textContent).toContain('14d')
  expect(detail.textContent).toContain('Fixture 57 <img src=x>')
  expect(detail.querySelector('time').dateTime).toBe('2026-10-07T01:00:00.000Z')
  expect(detail.querySelector('a').href).toBe('https://jira.example.test/browse/BCVE-57')
  expect(document.querySelectorAll('img, script')).toHaveLength(0)
})

it.each(['assignee', 'processor'])('keeps old snapshot base details visible with unknown labels in %s mode', (groupBy) => {
  const snapshot = snapshotOf()
  const old = { ...snapshot, rows: snapshot.rows.map(({ labelProcessors, ...item }) => item) }
  const before = JSON.stringify(old)
  const { document } = render(old, { groupBy })
  expect(visibleKeys(document)).toHaveLength(57)
  expect(document.querySelector('.issue-table').textContent).toContain('yaoli')
  expect(document.querySelector('.issue-table').textContent).toMatch(/processor label evidence unavailable/i)
  expect(document.querySelector('.issue-table').textContent).not.toMatch(/No recognized processor label/)
  expect(JSON.stringify(old)).toBe(before)
})

it.each([
  { groupBy: 'assignee', responsibleQe: OWNER },
  { groupBy: 'processor', processorQe: LIVE_ACCOUNT_IDS.yatong },
])('ignores obsolete group-page selection and preserves every matching detail: %o', (selection) => {
  const snapshot = snapshotOf()
  const filters = { ...selection, page: '2', q: 'Fixture' }
  const { view, document } = render(snapshot, filters)
  expect(view.rows).toHaveLength(57)
  expect(visibleKeys(document)).toHaveLength(114)
  expect(document.querySelectorAll('.issue-table')).toHaveLength(2)
  expect(document.querySelectorAll('.np-pages, .np-all')).toHaveLength(0)
  const searched = render(snapshot, { ...filters, q: 'Fixture 57' })
  expect(visibleKeys(searched.document)).toEqual(['BCVE-57', 'BCVE-57'])
  expect(searched.view.qeSections.every((group) => group.expanded)).toBe(true)
})
