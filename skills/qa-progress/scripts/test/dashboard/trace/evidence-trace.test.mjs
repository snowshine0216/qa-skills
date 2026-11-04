import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { projection } from '../calendar/ui-fixture.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'

// M3: the evidence table explains every row, filters by why a row is not counted, and fetches its trace on open.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const SCRIPTS = ['render.js', 'setup-line.js', 'script-outcomes/view.js', 'pr-measures/view.js', 'feature-execution/view.js',
  'quality/view.js', 'record-view.js', 'calendar-json-display.js', 'calendar-sources.js', 'rtt/view.js', 'rca/view.js',
  'trace/glossary.js', 'trace/format.js', 'trace/record-trace.js', 'trace/source-trace.js', 'trace/exclusion-filter.js',
  'layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js', 'trace/controller.js']
const ALL = { areas: ['rtt', 'script-fix', 'rca', 'feature-testing'], metrics: ['rtt-outcomes', 'script-outcomes', 'pr-measures',
  'rca-membership', 'rca-stages', 'feature-execution', 'candidate-quality', 'issue-attribution'] }
const SITE = 'strategyagile.atlassian.net'
const tick = () => new Promise(resolve => setTimeout(resolve, 10))
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function window(responses = {}) {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117/' })
  opened.push(dom)
  const calls = [], copied = []
  dom.window.fetch = async path => { calls.push(path)
    const key = Object.keys(responses).find(prefix => path.startsWith(prefix))
    return key ? { ok: true, status: 200, json: async () => responses[key] } : { ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND' }) } }
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: { writeText: async text => { copied.push(text) } } })
  for (const name of SCRIPTS) dom.window.eval(asset(name))
  return { win: dom.window, calls, copied }
}
const retained = { kind: 'retained-original', sourceId: 'jira-rtt:abc', path: 'output/qa-progress/dashboard/rtt/evidence/abc.json', sha256: 'abc' }
const event = (key, eventId, eventTime, overrides = {}) => ({ recordId: `rtt:${key}`, eventId, key, eventTime,
  outcome: 'pass', effectiveOutcome: 'pass', selection: 'selected', trace: { kind: 'fix-comment', commentId: '1' },
  identity: { site: SITE, aliases: [] }, gaps: [], proofRefs: [{ sourceId: 'ai-verify-pass', sha256: 'x' }, retained], ...overrides })
const pr = (number, mergedAt) => ({ recordId: `pr:${number}`, repository: 'org/repo', number, mergedAt, readState: 'ok',
  state: 'closed', suggested: { kind: 'ai-fix' }, confirmation: { state: 'none', answer: null } })
const rttDay = (date, status, eventIds) => ({ ...projection.days[0].rtt, status, retainedCount: eventIds.length,
  reasons: eventIds.length ? [{ outcome: 'pass', code: null, count: eventIds.length, eventIds }] : [] })
const empty = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-27', '2026-10-28') })
const data = () => ({ ...projection, targets: [], setup: [],
  days: [
    { date: '2026-10-27', rtt: rttDay('2026-10-27', 'complete', ['e1', 'e2']), pr: { recordIds: ['pr:7'] },
      attribution: { rows: [{ key: 'BCIN-9', provider: SITE, labels: ['ai-filed'], createdAt: '2026-10-27T01:00:00Z', involved: true, filed: true }] } },
    { date: '2026-10-28', rtt: rttDay('2026-10-28', 'complete-empty', []), pr: { recordIds: [] } }],
  rtt: { details: [event('BCIN-1', 'e1', '2026-10-26T17:30:00Z'), event('BCIN-2', 'e2', '2026-10-27T01:57:00Z'),
    event('BCIN-4', 'e4', '2026-10-27T02:00:00Z', { selection: 'superseded', gaps: [{ code: 'verification-comment-edited' }] })],
  components: {}, reasons: [], gaps: [] },
  pr: { ...empty.pr, details: [pr(7, '2026-10-27T03:50:49Z')] },
})
const render = (win, value = data()) => { win.qaCalendarView.render(value, ALL, win.document); return win.document }
const visibleKeys = document => [...document.querySelectorAll('tr.evidence-row')].filter(row => !row.hidden).map(row => row.querySelector('th').textContent)

describe('evidence rows carry their trace', () => {
  it('an RTT row names its event and the retained Jira source; PR and attribution rows link to the provider', () => {
    const { win } = window()
    const document = render(win)
    const rtt = document.querySelector('tr.evidence-row[data-area="RTT"] details.record-trace')
    expect(rtt.dataset).toMatchObject({ eventId: 'e1', sourceId: 'jira-rtt:abc', recordId: 'rtt:BCIN-1' })
    expect(document.querySelector('tr.evidence-row[data-area="PR"] a.trace-issue').href).toBe('https://github.com/org/repo/pull/7')
    expect(document.querySelector('tr.evidence-row[data-area="Attribution"] a.trace-issue').href).toBe(`https://${SITE}/browse/BCIN-9`)
  })
})

describe('"Why is this excluded?" filter', () => {
  it('offers counted, not counted, and each reason a row is not counted, with counts', () => {
    const { win } = window()
    const options = [...render(win).querySelectorAll('#evidence-filter option')].map(option => option.textContent)
    expect(options).toEqual(['All records (5)', 'Counted (3)', 'Not counted, any reason (2)',
      'Not counted · superseded by a later verification (1)', 'Awaiting owner confirmation (1)'])
  })

  it('shows only the rows for the chosen reason, with the reason explained, and keeps the choice across a re-render', () => {
    const { win } = window()
    let document = render(win)
    const select = document.getElementById('evidence-filter')
    select.value = [...select.options].find(option => option.textContent.startsWith('Not counted · superseded')).value
    select.dispatchEvent(new win.Event('change', { bubbles: true }))
    expect(visibleKeys(document)).toEqual(['BCIN-4'])
    expect(document.querySelector('.evidence-filter-note').textContent).toBe('Not counted: a later verification of the same issue replaces it.')
    expect(document.querySelector('tbody.day-group[data-date="2026-10-28"]').hidden).toBe(true)
    document = render(win)
    expect(visibleKeys(document)).toEqual(['BCIN-4'])
    select.value = 'all'
  })
})

describe('trace controller', () => {
  const jira = { found: true, eventId: 'e1', issue: { id: '1', key: 'BCIN-1', url: `https://${SITE}/browse/BCIN-1`, status: 'Done', labels: [] },
    clock: { kind: 'comment', id: '1', created: '2026-10-26T13:30:00.000-0400' }, comment: null, outcome: { value: 'pass', from: 'label', label: 'ai-fix-confirmation' },
    decision: { rule: 'fix-comment', fixComments: 1, verifyComments: 0 }, labelChanges: [], query: { sourceId: 'ai-verify-pass', jql: 'labels = x' },
    read: { comments: { status: 'complete', terminalReached: true, count: 1 }, history: { status: 'complete', terminalReached: true, count: 0 } } }
  const record = { rawValue: 'pass', effectiveValue: 'pass', history: [] }

  it('fetches the Jira trace and the saved record once when a row trace is opened', async () => {
    const { win, calls } = window({ '/api/record-trace': jira, '/api/record-identities/': record })
    const details = render(win).querySelector('tr.evidence-row[data-area="RTT"] details.record-trace')
    details.open = true
    await tick()
    expect(calls).toEqual([`/api/record-trace?eventId=e1&sourceId=${encodeURIComponent('jira-rtt:abc')}`,
      `/api/record-identities/v1-${encodeURIComponent('rtt:BCIN-1')}`])
    expect(details.querySelector('[data-trace-slot="jira"]').textContent).toContain('Event time: comment 1')
    expect(details.querySelector('[data-trace-slot="record"]').textContent).toContain('no owner corrections')
    details.open = false; await tick(); details.open = true; await tick()
    expect(calls).toHaveLength(2)
  })

  it('says why a trace could not be read', async () => {
    const { win } = window()
    const details = render(win).querySelector('tr.evidence-row[data-area="RTT"] details.record-trace')
    details.open = true
    await tick()
    expect(details.querySelector('[data-trace-slot="jira"]').textContent).toBe('Trace unavailable: NOT_FOUND (HTTP 404).')
  })

  it('copies a query and confirms it', async () => {
    const { win, copied } = window({ '/api/record-trace': jira, '/api/record-identities/': record })
    const document = render(win)
    const details = document.querySelector('tr.evidence-row[data-area="RTT"] details.record-trace')
    details.open = true
    await tick()
    const button = details.querySelector('button[data-copy]')
    button.click()
    await tick()
    expect(copied).toEqual(['labels = x'])
    expect(button.textContent).toBe('Copied')
  })

  it('fetches a source trace in the Sync drawer when its Trace is opened', async () => {
    const trace = { schema: 'qa-progress-source-trace/v1', sourceId: 'jira-rtt-verification', provider: 'jira', site: SITE, state: 'partial',
      evidence: 'verified', startedAt: '2026-11-04T01:50:54Z', finishedAt: '2026-11-04T01:51:54Z', durationMs: 60000,
      syncRange: { startDate: '2026-10-29', endDate: '2026-11-04', timeZone: 'Asia/Shanghai', backfill: false },
      queries: [], requests: { timing: 'none', summary: null, entries: [] }, why: [] }
    const { win, calls } = window({ '/api/source-trace': trace })
    const key = '["local","jira-rtt-verification"]'
    win.eval(asset('sync/summary.js')); win.eval(asset('sync/view.js'))
    win.qaSyncView.render({ attemptId: 'a-1', revision: 1, state: 'partial', request: { syncStart: '2026-10-29', syncEnd: '2026-11-04',
      requestedSources: [{ sourceKey: key, adapter: 'jira-rtt/v1', descriptor: { id: 'jira-rtt-verification' } }] },
      sources: [{ sourceKey: key, state: 'partial', receipt: { reason: 'RTT_SEARCH_INCOMPLETE', untimedIds: [], excludedIds: [] } }] })
    const details = win.document.querySelector('#sync-receipts details.source-trace')
    expect(details.dataset).toMatchObject({ attemptId: 'a-1', sourceKey: key })
    expect(win.document.querySelector('#sync-receipts .sync-reason').textContent)
      .toContain('At least one RTT Jira query did not finish, so issues may be missing.')
    details.open = true
    await tick()
    expect(calls).toEqual([`/api/source-trace?attemptId=a-1&sourceKey=${encodeURIComponent(key)}`])
    expect(details.textContent).toContain('Nothing is missing from this read.')
  })
})
