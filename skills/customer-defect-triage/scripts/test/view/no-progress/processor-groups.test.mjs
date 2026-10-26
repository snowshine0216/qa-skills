import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'
import { parseView, toSearch } from '../../../../static/state.mjs'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'

const snapshot = { id: 'a'.repeat(64), asOf: '2026-10-26T00:00:00Z', kind: 'hourly', rows: [{
  issueKey: 'BCVE-1', jiraUrl: 'https://jira.example.test/browse/BCVE-1', summary: '<img src=x onerror=bad()>',
  inactivityDays: 40, lastMeaningfulProgressAt: '2026-09-01T00:00:00Z',
  currentAssignee: { displayName: 'Current assignee' }, responsibleQe: { displayName: 'Confirmed owner' },
  labelProcessors: [{ accountId: 'qe-1', displayName: 'Ada <script>', labels: ['Ada_Q1', '</textarea><script>bad()</script>'] }],
}] }
const render = (patch = {}, query = {}) => new JSDOM(renderNoProgressGroups({
  ...buildNoProgressView(snapshot), ...patch }, { view: 'no-progress', q: '', snapshot: snapshot.id, ...query })).window.document

it('renders jump links and open sections, without obsolete grouping tabs or pagination', () => {
  const document = render({}, { responsibleQe: 'old', processorQe: 'qe-1', page: '3' })
  expect(document.querySelectorAll('[aria-label="Group by"], [data-group-owner], .np-pages, .np-all')).toHaveLength(0)
  expect(document.querySelector('.jump-chip').getAttribute('href')).toBe('#qe-0')
  expect(document.querySelector('.qe-section').hidden).toBe(false)
  expect(document.querySelectorAll('.issue-table tbody tr')).toHaveLength(1)
  expect(document.querySelector('[data-search-status]').textContent).toContain('1 QE memberships across 1 unique issues')
})
it('shows readonly root and section source filters and safe external actions', () => {
  const document = render()
  expect(document.querySelectorAll('[data-copy-jql]')).toHaveLength(2)
  expect(document.querySelectorAll('[data-jql-export] textarea[readonly]')).toHaveLength(2)
  expect(document.querySelectorAll('[data-jql-export] a.action[target="_blank"][rel="noopener noreferrer"]')).toHaveLength(2)
  expect(document.querySelector('.qe-section [data-copy-jql]').closest('[hidden]')).toBeNull()
  expect(document.body.textContent).toContain('Jira may return more issues')
  expect(document.querySelector('textarea').value).not.toMatch(/key in/i)
})
it('escapes source text, labels, names, and query text and prevents active unsafe links', () => {
  const unsafe = { ...snapshot, rows: snapshot.rows.map(row => ({ ...row, jiraUrl: 'javascript:alert(1)' })) }
  const document = new JSDOM(renderNoProgressGroups(buildNoProgressView(unsafe), {})).window.document
  expect(document.querySelectorAll('script, img, a[href^="javascript:"]')).toHaveLength(0)
  expect(document.querySelectorAll('.table-wrap .label-token')).toHaveLength(2)
  expect(document.body.textContent).toContain('Ada_Q1')
  expect(document.body.textContent).toContain('Ada <script>')
  expect(document.querySelector('[data-issue-key]').tagName).toBe('SPAN')
})
it('preserves all legacy details in an explicit unknown section and offers latest recovery', () => {
  const old = { ...snapshot, rows: snapshot.rows.map(({ labelProcessors, ...row }) => row) }
  const document = new JSDOM(renderNoProgressGroups(buildNoProgressView(old), { q: 'Fixture & key' })).window.document
  expect(document.querySelector('.qe-section').dataset.section).toBe('unknown')
  expect(document.body.textContent).toMatch(/processor label evidence is unavailable/i)
  expect(document.querySelector('.issue-table').textContent).toContain('Confirmed owner')
  expect(document.querySelector('.qe-section textarea')).toBeNull()
  expect(document.querySelector('.qe-section [data-copy-jql]').disabled).toBe(true)
  const latest = [...document.querySelectorAll('a')].find(a => a.textContent === 'Open latest complete snapshot')
  expect(new URL(latest.href, 'http://local').searchParams.has('snapshot')).toBe(false)
})
it('makes missing origin explicit and never emits an empty external Jira link', () => {
  const document = render({ sourceFilter: { jql: 'source filter', jiraUrl: null, reason: 'Jira origin unavailable.' } })
  expect(document.querySelector('.root-actions a')).toBeNull()
  expect(document.querySelector('.root-actions [data-copy-jql]').disabled).toBe(false)
  expect(document.querySelector('.root-export textarea').value).toBe('source filter')
  expect(document.body.textContent).toContain('Jira origin unavailable.')
})
it('keeps current assignee and confirmed owner as row facts for obsolete assignee URLs', () => {
  const document = render({}, { groupBy: 'assignee' })
  expect(document.querySelector('.issue-table').textContent).toContain('Confirmed owner')
  expect(document.querySelector('.issue-table').textContent).toContain('Current assignee')
  expect(document.querySelectorAll('.table-wrap .label-token')).toHaveLength(2)
  expect(document.querySelector('[data-group-owner]')).toBeNull()
})
it('retains search in unavailable snapshot recovery without the historical pin', () => {
  const document = render({ error: 'missing', latestSnapshotHref: undefined }, { q: 'Fixture & key' })
  const params = new URL(document.querySelector('a').href, 'http://local').searchParams
  expect(params.get('groupBy')).toBe('processor')
  expect(params.get('q')).toBe('Fixture & key')
  expect(params.has('snapshot')).toBe(false)
})
it('explains an empty search without claiming the snapshot population is empty', () => {
  const document = render({ qeSections: [], totalCount: 78, matchingCount: 0 })
  expect(document.body.textContent).toContain('No issues match this search in this snapshot.')
  expect(document.body.textContent).not.toContain('No issues meet the lifecycle threshold')
})
it('preserves legacy URL fields across serialization without allowing them to truncate UI rows', () => {
  const state = { view: 'no-progress', groupBy: 'processor', processorQe: 'account & /?', snapshot: snapshot.id, q: 'x & y', page: '2' }
  expect(parseView(toSearch(state))).toMatchObject(state)
  expect(toSearch({ view: 'no-progress', groupBy: 'assignee' })).toBe('?view=no-progress')
})
