import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'
import { parseView, toSearch } from '../../../../static/state.mjs'

const jqlExport = { count: 76, jql: 'key in ("BCVE-1", "BCVE-2")', jiraUrl: 'https://jira.example.test/issues/?jql=keys' }
const snapshot = { id: 'a'.repeat(64), asOf: '2026-10-26T00:00:00Z', kind: 'complete' }
const group = { groupId: 'qe-1', processorQe: 'qe-1', displayName: 'Ada <script>', count: 76,
  matchingCount: 76, page: 1, pages: 4, pageSize: 25, expanded: true, oldestInactivityDays: 40,
  href: '/?view=no-progress&groupBy=processor&processorQe=qe-1', jqlExport,
  rows: [{ issueKey: 'BCVE-1', jiraUrl: 'https://jira.example.test/browse/BCVE-1', summary: '<img src=x onerror=bad()>',
    inactivityDays: 40, lastMeaningfulProgressAt: '2026-09-01T00:00:00Z',
    labelProcessors: [{ accountId: 'qe-1', displayName: 'Ada <script>', labels: ['Ada_Q1', '</textarea><script>bad()</script>'] }] }] }
const render = (patch = {}, query = {}) => new JSDOM(renderNoProgressGroups({ snapshot,
  groupBy: 'processor', processorEvidenceAvailable: true, totalCount: 78, matchingCount: 77,
  groups: [group], jqlExport: { ...jqlExport, count: 77 }, ...patch },
{ view: 'no-progress', groupBy: 'processor', q: 'Fixture & key', snapshot: snapshot.id, ...query })).window.document

describe('processor grouping presentation', () => {
  it('renders stable grouping links, unique counts and the overlap explanation', () => {
    const document = render({}, { responsibleQe: 'old', processorQe: 'qe-1', page: '3' })
    const links = [...document.querySelectorAll('[aria-label="Group by"] a')]
    expect(links.map((a) => a.textContent)).toEqual(['Current QE assignee', 'QE processor labels'])
    for (const link of links) {
      const params = new URL(link.href, 'http://local').searchParams
      expect(params.get('snapshot')).toBe(snapshot.id)
      expect(params.get('q')).toBe('Fixture & key')
      expect(params.has('responsibleQe')).toBe(false)
      expect(params.has('processorQe')).toBe(false)
      expect(params.has('page')).toBe(false)
    }
    expect(links[1].getAttribute('aria-current')).toBe('page')
    expect(document.body.textContent).toContain('77 unique matching issues')
    expect(document.body.textContent).toMatch(/groups may overlap/i)
    const next = [...document.querySelectorAll('.np-pages a')][0]
    expect(new URL(next.href, 'http://local').searchParams.get('processorQe')).toBe('qe-1')
  })

  it('shows export actions for all matching issues and collapsed groups across pages', () => {
    const document = render({ groups: [{ ...group, expanded: false, rows: [] }] })
    expect(document.querySelectorAll('[data-copy-jql]')).toHaveLength(2)
    expect([...document.querySelectorAll('[data-jql-export] textarea')].map((n) => n.value)).toEqual([jqlExport.jql, jqlExport.jql])
    expect(document.querySelectorAll('[data-jql-export] textarea[readonly]')).toHaveLength(2)
    expect(document.querySelectorAll('[data-jql-export] a[target="_blank"][rel="noopener noreferrer"]')).toHaveLength(2)
    expect(document.querySelector('.np-group [data-copy-jql]').closest('[hidden]')).toBeNull()
    expect(document.body.textContent).toContain('76 matching issues')
    expect(document.body.textContent).toContain('current details')
  })

  it('escapes source text in row label chips, names, query text and fallback textarea', () => {
    const document = render({ jqlExport: { ...jqlExport, jql: '</textarea><script>bad()</script>' } })
    expect(document.querySelectorAll('script, img')).toHaveLength(0)
    expect(document.querySelector('[data-jql-export] textarea').value).toBe('</textarea><script>bad()</script>')
    expect(document.querySelectorAll('.np-processor-label')).toHaveLength(2)
    expect(document.body.textContent).toContain('Ada_Q1')
    expect(document.body.textContent).toContain('Ada <script>')
  })

  it('marks old snapshot label evidence unavailable and opens latest without historical pin or selection', () => {
    const document = render({ processorEvidenceAvailable: false, groups: [], latestSnapshotHref: '/?view=no-progress&groupBy=processor&q=Fixture+%26+key' })
    expect(document.body.textContent).toMatch(/processor label evidence is unavailable/i)
    expect(document.body.textContent).not.toMatch(/No issues meet|No recognized processor label|0.*groups/)
    const latest = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Open latest complete snapshot')
    const params = new URL(latest.href, 'http://local').searchParams
    expect(params.get('groupBy')).toBe('processor')
    expect(params.get('q')).toBe('Fixture & key')
    expect(params.has('snapshot')).toBe(false)
  })

  it('disables empty exports without an empty Jira link', () => {
    const document = render({ groups: [], matchingCount: 0, totalCount: 0, jqlExport: { count: 0, jql: '', jiraUrl: null } })
    expect(document.querySelector('[data-copy-jql]').disabled).toBe(true)
    expect(document.querySelector('[data-jql-export] a')).toBeNull()
    expect(document.querySelector('[data-jql-export] textarea')).toBeNull()
  })

  it('keeps legacy assignee grouping and confirmed owner labels intact', () => {
    const document = render({ groupBy: 'assignee', groups: [{ ...group, groupId: undefined, responsibleQe: 'owner-1',
      rows: [{ ...group.rows[0], responsibleQe: { displayName: 'Confirmed owner' } }] }] }, { groupBy: 'assignee' })
    expect(document.body.textContent).toContain('Confirmed responsible QE')
    expect(document.body.textContent).toContain('Confirmed owner')
    expect(document.querySelector('[data-group-owner]').dataset.ownerIdentity).toBe('owner-1')
    expect(document.querySelectorAll('.np-processor-label')).toHaveLength(0)
    expect(document.body.textContent).not.toMatch(/groups may overlap/i)
  })

  it('retains processor mode and search in unavailable snapshot recovery links', () => {
    const document = render({ error: 'missing', groupBy: undefined })
    const params = new URL(document.querySelector('a').href, 'http://local').searchParams
    expect(params.get('groupBy')).toBe('processor')
    expect(params.get('q')).toBe('Fixture & key')
    expect(params.has('snapshot')).toBe(false)
  })

  it('explains an empty search without claiming the snapshot population is empty', () => {
    const document = render({ groups: [], totalCount: 78, matchingCount: 0, jqlExport: { count: 0, jql: '', jiraUrl: null } })
    expect(document.body.textContent).toContain('No issues match this search in this snapshot.')
    expect(document.body.textContent).not.toContain('No issues meet the lifecycle threshold')
  })

  it('preserves processor identity, snapshot, search and page through URL reload', () => {
    const state = { view: 'no-progress', groupBy: 'processor', processorQe: 'account & /?', snapshot: snapshot.id, q: 'x & y', page: '2' }
    expect(parseView(toSearch(state))).toMatchObject(state)
    expect(toSearch({ view: 'no-progress', groupBy: 'assignee' })).toBe('?view=no-progress')
  })
})
