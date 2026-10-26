import { it, expect } from 'vitest'
import { fixture, item, snapshot, report } from './fixtures/alignment-http.mjs'

const unsupported = { toString: null }
const dailyWith = fields => ({ ...report([]), streams: [{ ...report([]).streams[0], ...fields }] })
const cases = [
  ['null coverage entry', { ...snapshot([]), coverage: [null] }],
  ['unsupported coverage entries', { ...snapshot([]), coverage: [false, [], unsupported] }],
  ['unsupported report state', dailyWith({ state: unsupported })],
  ['unsupported report quality', dailyWith({ quality: false })],
  ['unsupported report metrics', dailyWith({ handled: true, succeeded: 1 })],
  ['unsupported report window start', { ...report([]), window: { ...report([]).window, start: unsupported } }],
  ['unsupported report window end', { ...report([]), window: { ...report([]).window, end: unsupported } }]
]

it.each(cases)('keeps healthy HTTP evidence and all stream rows with %s', async (name, bad) => {
  const h = await fixture([['bad', bad], ['healthy', snapshot([item('HEALTHY-FAIL', 'rtt', { outcome: 'failed' })])]])
  try {
    expect(h.intake).toMatchObject({ accepted: 2, rejected: [] })
    await h.change('date', '2026-10-26')
    const api = await (await fetch(`${h.url}/api/items?period=daily&date=2026-10-26`)).json()
    expect(api.items.map(row => row.key)).toContain('HEALTHY-FAIL')
    expect(h.doc.querySelector('#status').textContent).not.toContain('Dashboard unavailable')
    expect(h.doc.querySelectorAll('.streams .row')).toHaveLength(4)
    expect(h.doc.querySelector('#selected-items').textContent).toContain('HEALTHY-FAIL')
    const row = h.doc.querySelector('.streams .row')
    if (name.includes('window') || name.includes('coverage')) expect(row.querySelector('.handled').textContent).toBe('unavailable')
    else expect(row.querySelector('.fail').textContent).toBe('1')
    if (name.includes('state')) expect(row.querySelector('.state').textContent).toBe('unavailable')
    if (name.includes('quality')) expect(row.querySelector('.quality').textContent).toContain('unavailable')
    if (name.includes('metrics')) {
      expect(row.querySelector('.handled').textContent).toBe('unavailable')
      expect(row.textContent).not.toContain('100%')
    }
  } finally { await h.close() }
})
