import { it, expect } from 'vitest'
import { fixture, item, snapshot, report, eventTime, observedAt } from './fixtures/alignment-http.mjs'

it.each([{}, [null, false, 'unsupported', []]].map(details => ({ details })))('keeps healthy rows and reports unavailable frozen details for $details', async ({ details }) => {
  const h = await fixture([['daily', report(details)], ['healthy', snapshot([item('HEALTHY-FAIL', 'rtt', { outcome: 'failed' })])]])
  try {
    expect(h.intake).toMatchObject({ accepted: 2, rejected: [] })
    await h.change('date', '2026-10-26')
    expect(h.doc.querySelector('#status').textContent).not.toContain('Dashboard unavailable')
    expect(h.doc.querySelectorAll('.streams .row')).toHaveLength(4)
    expect(h.doc.querySelector('#selected-items').textContent).toContain('HEALTHY-FAIL')
    h.doc.querySelector('[data-stream="rtt"]').click()
    expect(h.doc.querySelector('#detail-rtt').textContent).toContain('Frozen report details unavailable')
    expect(h.doc.querySelectorAll('#detail-rtt .key')).toHaveLength(1)
    expect(h.doc.querySelector('#detail-rtt .key').textContent).toBe('HEALTHY-FAIL')
    expect(h.doc.querySelector('.row .fail').textContent).toBe('1')
  } finally { await h.close() }
})

it('joins equivalent offset instants without duplicating failed cards and retains verified provenance', async () => {
  const event = item('SYN-FAILED', 'rtt', { outcome: 'failed', reason: 'retained failure' })
  const detail = { time: '2026-10-26T09:00:00+08:00', item: event.key, outcome: event.outcome, reason: event.reason }
  const h = await fixture([['daily', report([detail], [event])]])
  try {
    await h.change('date', '2026-10-26')
    h.doc.querySelector('[data-stream="rtt"]').click()
    expect(h.doc.querySelectorAll('#detail-rtt .key')).toHaveLength(1)
    expect(h.doc.querySelector('#detail-rtt').textContent).toContain(eventTime)
    expect(h.doc.querySelector('#detail-rtt a[href="/api/evidence?id=daily"]')).not.toBeNull()
    expect(h.doc.querySelector('#detail-rtt').textContent).toContain('Source SHA-256')
    expect(h.doc.querySelector('.row .fail').textContent).toBe('1')
  } finally { await h.close() }
})

it('uses every mixed-stream retained revision for freshness independently of date, search and current source links', async () => {
  const shared = item('SHARED-FEATURE', 'feature-testing', { observedAt })
  const sources = ['a', 'b'].map(id => [id, snapshot([
    { ...shared, title: `Conflicting title ${id}` }, item(`RTT-${id}`, 'rtt')])])
  const h = await fixture(sources)
  try {
    const retained = await (await fetch(`${h.url}/api/items?period=all`)).json()
    expect(retained.items.find(row => row.key === shared.key).revisionStatus).toBe('ambiguous')
    expect(retained.items.find(row => row.key === shared.key).revisions.map(row => row.intakeSourceId)).toEqual(['a', 'b'])
    await h.change('date', '2026-11-01')
    await h.change('stream', 'feature-testing')
    expect(h.doc.querySelector('.row').textContent).toContain('Stale observation')
    expect(h.doc.querySelector('#status').textContent).toContain('0 timed records')
    await h.change('search', 'no-match')
    expect(h.doc.querySelector('.row').textContent).toContain('Stale observation')
    expect(h.doc.querySelector('#retained-items').textContent).not.toContain(shared.key)
    expect(h.requests.filter(path => path.startsWith('/api/evidence'))).toEqual([])
    await h.change('date', '2026-10-25')
    expect(h.doc.querySelector('.row').textContent).not.toContain('Stale observation')
    expect(h.doc.querySelector('.row').textContent).not.toContain('Freshness unknown')
    await h.change('date', '2026-11-01')
    expect(h.doc.querySelector('.row').textContent).toContain('Stale observation')
  } finally { await h.close() }
})
