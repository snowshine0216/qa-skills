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
