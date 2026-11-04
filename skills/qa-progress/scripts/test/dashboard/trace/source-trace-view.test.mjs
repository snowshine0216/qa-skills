import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function view() {
  const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of ['calendar-json-display.js', 'trace/glossary.js', 'trace/format.js', 'trace/source-trace.js']) dom.window.eval(asset(name))
  return { render: trace => { dom.window.document.getElementById('host').innerHTML = dom.window.qaSourceTrace.html(trace); return dom.window.document } }
}
const JQL = 'labels in (ai-verify-pass, ai-fix-confirmation) AND updated >= "2026-10-28 04:00" ORDER BY created ASC'
const trace = (overrides = {}) => ({ schema: 'qa-progress-source-trace/v1', sourceId: 'jira-rtt-verification', provider: 'jira',
  site: 'strategyagile.atlassian.net', state: 'partial', evidence: 'verified',
  startedAt: '2026-11-04T01:50:54.403Z', finishedAt: '2026-11-04T01:56:50.275Z', durationMs: 355872,
  syncRange: { startDate: '2026-10-29', endDate: '2026-11-04', timeZone: 'Asia/Shanghai', backfill: false },
  queries: [
    { sourceId: 'ai-verify-pass', language: 'jql', query: JQL, fields: ['labels', 'comment'], pageSize: 100, status: 'failed',
      terminalReached: false, pages: 0, issues: 0, error: { code: 'READ_FAILURE', status: null } },
    { sourceId: 'ai-verify-failed', language: 'jql', query: 'labels = ai-verify-failed', fields: ['labels'], pageSize: 100, status: 'complete',
      terminalReached: true, pages: 1, issues: 0, error: null }],
  requests: { timing: 'recorded', summary: { count: 2, failed: 1, slowestMs: 355000, totalMs: 355500 }, entries: [
    { index: 0, method: 'POST', path: '/rest/api/3/search/jql', ok: false, status: null, code: 'READ_FAILURE', durationMs: 355000 },
    { index: 1, method: 'POST', path: '/rest/api/3/search/jql', ok: true, status: null, code: null, durationMs: 500 }] },
  why: [{ code: 'RTT_SEARCH_INCOMPLETE' }, { code: 'QUERY_INCOMPLETE', sourceId: 'ai-verify-pass', status: 'failed', error: 'READ_FAILURE' }],
  ...overrides })

describe('qaSourceTrace.html', () => {
  it('shows the read window, its duration and the captured Sync range in Shanghai time', () => {
    const text = view().render(trace()).body.textContent
    expect(text).toContain('Read 11-04 09:50:54 → 09:56:50 (Asia/Shanghai) · 5 min 56 s')
    expect(text).toContain('Sync range 2026-10-29 → 2026-11-04 · Asia/Shanghai · Backfill off')
  })

  it('lists each query with fields, page size, pages, issues, terminal flag and result, plus copy and open-in-Jira actions', () => {
    const document = view().render(trace())
    const rows = [...document.querySelectorAll('.trace-query')]
    expect(rows).toHaveLength(2)
    expect(rows[0].querySelector('code').textContent).toBe(JQL)
    expect(rows[0].textContent).toContain('Fields labels, comment · page size 100')
    expect(rows[0].textContent).toContain('0 pages · 0 issues · did not reach the last page')
    expect(rows[0].textContent).toContain('Failed · READ_FAILURE')
    expect(rows[1].textContent).toContain('1 page · 0 issues · reached the last page')
    const copy = rows[0].querySelector('button[data-copy]')
    expect(copy.textContent).toBe('Copy JQL')
    expect(copy.dataset.copy).toBe(JQL)
    expect(rows[0].querySelector('a.trace-open').href).toBe(`https://strategyagile.atlassian.net/issues/?jql=${encodeURIComponent(JQL)}`)
  })

  it('lists every request with method, path, result and time, and the summary', () => {
    const document = view().render(trace())
    const cells = [...document.querySelectorAll('.trace-requests tbody tr')].map(row => [...row.cells].map(cell => cell.textContent))
    expect(cells).toEqual([['1', 'POST', '/rest/api/3/search/jql', 'Failed · READ_FAILURE', '355,000 ms'],
      ['2', 'POST', '/rest/api/3/search/jql', 'OK', '500 ms']])
    expect(document.querySelector('.trace-requests').textContent).toContain('2 requests · 1 failed · slowest 355,000 ms · total 355,500 ms')
  })

  it('explains in words why the source is partial', () => {
    const items = [...view().render(trace()).querySelectorAll('.trace-why li')].map(item => item.textContent)
    expect(items).toEqual(['At least one RTT Jira query did not finish, so issues may be missing.',
      'Query ai-verify-pass did not finish (failed · READ_FAILURE: The request failed without an HTTP status, usually a network error or a timeout.).'])
  })

  it('says when request timing was not recorded and when nothing is missing', () => {
    const untimed = trace({ state: 'succeeded', why: [], requests: { timing: 'not-recorded', summary: { count: 1, failed: 0, slowestMs: null, totalMs: null },
      entries: [{ index: 0, method: 'POST', path: '/rest/api/3/search/jql', ok: true, status: null, code: null, durationMs: null }] } })
    const text = view().render(untimed).body.textContent
    expect(text).toContain('This read ran before request timing was recorded; paths and failures come from the sealed request log.')
    expect(text).toContain('not timed')
    expect(text).toContain('Nothing is missing from this read.')
    expect(view().render(trace({ requests: { timing: 'none', summary: null, entries: [] } })).body.textContent)
      .toContain('No per-request log was kept for this read.')
  })

  it('links a GitHub query to GitHub search and names a retained file read', () => {
    const github = trace({ provider: 'github', site: 'o/r', queries: [{ sourceId: 'automation-prs', language: 'github', query: 'repo:o/r is:pr',
      fields: ['title'], pageSize: null, status: 'complete', terminalReached: true, pages: 3, issues: 231, error: null }] })
    const document = view().render(github)
    expect(document.querySelector('button[data-copy]').textContent).toBe('Copy query')
    expect(document.querySelector('a.trace-open').href).toBe(`https://github.com/search?type=pullrequests&q=${encodeURIComponent('repo:o/r is:pr')}`)
    const file = view().render(trace({ provider: 'retained-file', site: null, queries: [], file: { path: 'output/x.json', sha256: 'f'.repeat(64) }, requests: { timing: 'none', summary: null, entries: [] }, why: [] }))
    expect(file.body.textContent).toContain('Read from a retained file on disk; no provider query ran. output/x.json')
  })
})
