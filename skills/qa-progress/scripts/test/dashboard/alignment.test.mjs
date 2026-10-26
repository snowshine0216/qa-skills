import { it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const row = (key, stream, eventTime, outcome = null, intakeSourceId = null) => ({ id: key, key, stream, eventTime, outcome, intakeSourceId, kind: 'membership', metadata: {} })
const rows = [row('UNTIMED-RCA', 'rca', null), row('OLD-PR', 'script-fix', '2026-10-20T01:00:00Z'),
  row('TODAY-FAIL', 'rtt', '2026-10-26T01:00:00Z', 'failed')]
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

function harness(sources = [], availableRows = rows, sourceEvidence = {}) {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117' })
  const requests = []
  const evidenceRequests = []
  dom.window.fetch = async url => {
    const parsed = new URL(url, 'http://localhost')
    if (parsed.pathname === '/api/evidence') {
      const sourceId = parsed.searchParams.get('id')
      evidenceRequests.push(sourceId)
      return { ok: sourceId in sourceEvidence, json: async () => sourceEvidence[sourceId] }
    }
    const params = parsed.searchParams
    requests.push(Object.fromEntries(params))
    const date = params.get('date'), period = params.get('period')
    const items = availableRows.filter(item => (!params.get('stream') || item.stream === params.get('stream')) &&
      (period === 'all' || !item.eventTime || (period !== 'daily' || item.eventTime.startsWith(date))) &&
      (!params.get('search') || JSON.stringify(item).toLowerCase().includes(params.get('search').toLowerCase())))
    return { ok: true, json: async () => ({ period, items, sources, rejected: [], gaps: [],
      window: period === 'all' ? null : { start: `${date}T00:00:00+08:00`, end: `${date}T23:59:59+08:00`, timeZone: 'Asia/Shanghai' } }) }
  }
  for (const name of ['render.js', 'overview.js', 'dashboard.js']) runInContext(asset(name), dom.getInternalVMContext())
  return { dom, document: dom.window.document, requests, evidenceRequests }
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

it('starts on the reference layout and separates selected events from untimed backlog and all retained evidence', async () => {
  const h = harness()
  try {
    await settle()
    expect(h.document.querySelector('h1').textContent).toBe('QA progress')
    expect(h.requests[0].period).toBe('daily')
    expect(h.document.querySelectorAll('.streams tbody > .row')).toHaveLength(4)
    expect(h.document.querySelector('#status').textContent).toContain('timed record')
    expect(h.document.querySelector('#backlog').textContent).toContain('UNTIMED-RCA')
    expect(h.document.querySelector('#selected-items').textContent).not.toContain('UNTIMED-RCA')
    expect(h.document.querySelector('#retained-items').textContent).toContain('OLD-PR')
    expect(h.document.querySelector('.streams').textContent).toContain('unavailable')
    expect(h.document.querySelector('#rca').textContent).toContain('RCAs added')
    expect(h.document.querySelector('#rca').textContent).not.toMatch(/added\s*1/)
  } finally { h.dom.window.close() }
})

it('renders real intake sources whose coverage is an object without failing the entire dashboard', async () => {
  const h = harness([{ id: 'snapshot', type: 'item-snapshot', coverage: { state: 'partial' }, streams: [] }])
  try {
    await settle()
    expect(h.document.querySelector('#status').textContent).not.toContain('Dashboard unavailable')
    expect(h.document.querySelectorAll('.streams .row')).toHaveLength(4)
  } finally { h.dom.window.close() }
})

it('automatically applies date, period tabs and stream changes to requests and visible rows', async () => {
  const h = harness()
  try {
    await settle()
    const date = h.document.querySelector('#date')
    date.value = '2026-10-20'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.requests.some(request => request.period === 'daily' && request.date === '2026-10-20')).toBe(true)
    expect(h.document.querySelector('#window').textContent).toContain('2026-10-20')
    expect(h.document.querySelector('#selected-items').textContent).toContain('OLD-PR')
    expect(h.document.querySelector('#selected-items').textContent).not.toContain('TODAY-FAIL')
    h.document.querySelector('[data-period="week"]').click()
    await settle()
    expect(h.requests.some(request => request.period === 'week')).toBe(true)
    expect(h.document.querySelector('[data-period="week"]').getAttribute('aria-pressed')).toBe('true')
    const stream = h.document.querySelector('#stream')
    stream.value = 'rtt'
    stream.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelectorAll('.streams tbody > .row')).toHaveLength(1)
    expect(h.document.querySelector('#retained-items').textContent).not.toContain('OLD-PR')
    expect(h.document.querySelector('#backlog').textContent).not.toContain('UNTIMED-RCA')
    for (const period of ['month', 'quarter']) {
      h.document.querySelector(`[data-period="${period}"]`).click()
      await settle()
      expect(h.requests.some(request => request.period === period)).toBe(true)
      expect(h.document.querySelector('#window').textContent).toContain(period === 'month' ? 'Monthly window' : 'Quarterly window')
    }
  } finally { h.dom.window.close() }
})

it('does not let an older load render after its delayed evidence lookup when a newer date has finished', async () => {
  const sourceId = 'delayed-snapshot'
  const evidence = deferred()
  const source = { id: sourceId, type: 'item-snapshot', updatedAt: '2026-10-23T00:00:00Z', streams: [] }
  const h = harness([source], rows, { [sourceId]: evidence.promise })
  try {
    await settle()
    expect(h.evidenceRequests).toEqual([sourceId])
    expect(h.document.querySelector('main').getAttribute('aria-busy')).toBe('true')

    const date = h.document.querySelector('#date')
    date.value = '2026-10-20'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('#window').textContent).toContain('2026-10-20')
    expect(h.document.querySelector('#selected-items').textContent).toContain('OLD-PR')
    expect(h.document.querySelector('main').getAttribute('aria-busy')).toBe('false')

    evidence.resolve({ items: [] })
    await settle()
    expect(h.document.querySelector('#window').textContent).toContain('2026-10-20')
    expect(h.document.querySelector('#selected-items').textContent).toContain('OLD-PR')
    expect(h.document.querySelector('#selected-items').textContent).not.toContain('TODAY-FAIL')
    expect(h.document.querySelector('main').getAttribute('aria-busy')).toBe('false')
  } finally {
    evidence.resolve({ items: [] })
    h.dom.window.close()
  }
})

it('date navigation advances the selected period and no-data dates retain only a separate backlog', async () => {
  const h = harness()
  try {
    await settle()
    const date = h.document.querySelector('#date')
    date.value = '2026-01-01'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('#status').textContent).toContain('0 timed records in selected window')
    expect(h.document.querySelector('#backlog').textContent).toContain('UNTIMED-RCA')
    expect(h.document.querySelector('#selected-items').textContent).toContain('No timed records')
    h.document.querySelector('#next').click()
    await settle()
    expect(date.value).toBe('2026-01-02')
    h.document.querySelector('#previous').click()
    await settle()
    expect(date.value).toBe('2026-01-01')
  } finally { h.dom.window.close() }
})

it('uses one directly matching report without reusing its totals for another selected window', async () => {
  const h = harness([{ id: 'report', type: 'daily-report', updatedAt: '2026-10-19T00:00:00Z',
    window: { start: '2026-10-20T00:00:00+08:00', end: '2026-10-20T23:59:59+08:00' },
    streams: [{ id: 'rtt', state: 'complete', handled: 10, succeeded: 8, failed: 1, blocked: 1, quality: 'Direct source quality' }] }])
  try {
    const date = h.document.querySelector('#date')
    date.value = '2026-10-20'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('.row .handled').textContent).toBe('10')
    expect(h.document.querySelector('.row').textContent).toContain('8 (80%)')
    expect(h.document.querySelector('.row').textContent).toContain('Stale observation')
    date.value = '2026-10-26'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('.row .handled').textContent).toBe('unavailable')
    expect(h.document.querySelector('.row').textContent).not.toContain('8 (80%)')
  } finally { h.dom.window.close() }
})

it('keeps stale source freshness visible when date, stream, and search filters hide its associated record', async () => {
  const sourceId = 'feature-labels-20261026'
  const source = { id: sourceId, type: 'item-snapshot', updatedAt: '2026-10-26T04:33:17+00:00', streams: [], coverage: [] }
  const observed = row('FEATURE-OBSERVATION', 'feature-testing', '2026-10-26T04:00:00Z', null, sourceId)
  const availableRows = [...rows, { ...observed, intakeSourceId: null }]
  const h = harness([source], availableRows, { [sourceId]: { items: [observed] } })
  try {
    await settle()
    const date = h.document.querySelector('#date')
    date.value = '2026-11-01'
    date.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    const stream = h.document.querySelector('#stream')
    stream.value = 'feature-testing'
    stream.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('#status').textContent).toContain('0 timed records in selected window')
    expect(h.document.querySelector('.row').textContent).toContain('Stale observation')
    expect(h.document.querySelector('.row').textContent).not.toContain('FEATURE-OBSERVATION')
    const search = h.document.querySelector('#search')
    search.value = 'no-match'
    search.dispatchEvent(new h.dom.window.Event('input', { bubbles: true }))
    await settle()
    expect(h.document.querySelector('.row').textContent).toContain('Stale observation')
    expect(h.requests.some(request => request.period === 'all' && request.stream === '' && request.search === '')).toBe(true)
  } finally { h.dom.window.close() }
})

it('expands failed and blocked selected-window records without inferring handled totals', async () => {
  const h = harness()
  try {
    h.document.querySelector('#date').value = '2026-10-26'
    h.document.querySelector('#date').dispatchEvent(new h.dom.window.Event('change', { bubbles: true }))
    await settle()
    const toggle = h.document.querySelector('[data-stream="rtt"]')
    expect(toggle).not.toBeNull()
    toggle.click()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(h.document.querySelector('#detail-rtt').hidden).toBe(false)
    expect(h.document.querySelector('#detail-rtt').textContent).toContain('TODAY-FAIL')
    expect(h.document.querySelector('.row .handled').textContent).toBe('unavailable')
  } finally { h.dom.window.close() }
})
