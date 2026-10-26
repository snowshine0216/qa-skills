import { it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'

const item = (key, stream, eventTime, outcome = null) => ({ id: key, key, stream, eventTime, outcome, kind: 'membership', metadata: {} })
async function idle(dom) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (dom.window.document.querySelector('main').getAttribute('aria-busy') === 'false') return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error('Dashboard did not settle')
}

it('real read-only HTTP data drives Shanghai bounds, stream filtering and distinct untimed membership in the DOM', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'alignment-http-')))
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T04:00:00Z', sourceRef: 'fixture', items: [
    item('UNTIMED', 'rca', null), item('START', 'rtt', '2026-10-25T16:00:00Z', 'blocked'),
    item('END', 'rtt', '2026-10-26T16:00:00Z'), item('EARLIER', 'script-fix', '2026-10-20T00:00:00Z')] })
  writeFileSync(join(root, 'source.json'), bytes)
  const dbPath = join(root, 'review.sqlite')
  await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'fixture', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) }] } })
  const { server, url } = await startServer({ root, dbPath, port: 0 })
  const dom = new JSDOM(await (await fetch(url)).text(), { runScripts: 'outside-only', url })
  dom.window.fetch = path => fetch(new URL(path, url))
  try {
    for (const name of ['render.js', 'overview.js', 'dashboard.js']) {
      runInContext(await (await fetch(`${url}/assets/${name}`)).text(), dom.getInternalVMContext())
    }
    await idle(dom)
    const doc = dom.window.document, date = doc.querySelector('#date')
    date.value = '2026-10-26'
    date.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelector('#window').textContent).toContain('[2026-10-26 00:00:00 UTC+8, 2026-10-27 00:00:00 UTC+8)')
    expect(doc.querySelector('#status').textContent).toContain('1 timed records in selected window · 1 untimed known items')
    expect(doc.querySelector('#selected-items').textContent).toContain('START')
    expect(doc.querySelector('#selected-items').textContent).not.toContain('END')
    expect(doc.querySelector('#backlog').textContent).toContain('UNTIMED')
    doc.querySelector('[data-stream="rtt"]').click()
    expect(doc.querySelector('#detail-rtt').textContent).toContain('START')
    expect(doc.querySelector('#detail-rtt').hidden).toBe(false)
    date.value = '2026-01-01'
    date.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelector('#status').textContent).toContain('0 timed records in selected window')
    expect(doc.querySelector('#backlog').textContent).toContain('UNTIMED')
    const stream = doc.querySelector('#stream')
    stream.value = 'script-fix'
    stream.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelectorAll('.streams .row')).toHaveLength(1)
    expect(doc.querySelector('#backlog').textContent).not.toContain('UNTIMED')
    expect(doc.querySelector('#retained-items').textContent).toContain('EARLIER')
    expect((await fetch(`${url}/api/items`, { method: 'POST' })).status).toBe(405)
    expect(readFileSync(join(root, 'source.json'), 'utf8')).toBe(bytes)
  } finally { dom.window.close(); await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }) }
})

it('expands exact frozen daily-report details only inside the matching Shanghai window', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'alignment-daily-report-')))
  const bytes = JSON.stringify({ schema: 'qa-progress-daily/v1', observedAt: '2026-10-26T04:00:00Z', sourceRef: 'frozen-daily',
    window: { start: '2026-10-26T00:00:00+08:00', end: '2026-10-27T00:00:00+08:00' },
    streams: [{ id: 'rtt', state: 'complete', handled: 1, succeeded: 0, failed: 1, blocked: 0, quality: 'Frozen daily report',
      details: [{ time: '2026-10-26T01:00:00Z', item: 'SYN-FAILED', outcome: 'failed', reason: 'retained failure' },
        { time: '2026-10-27T01:00:00Z', item: 'NEXT-DAY', outcome: 'failed', reason: 'outside frozen window' }] }] })
  writeFileSync(join(root, 'daily.json'), bytes)
  const dbPath = join(root, 'review.sqlite')
  await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'frozen-daily', type: 'daily-report', path: 'daily.json', sha256: sha256(bytes) }] } })
  const { server, url } = await startServer({ root, dbPath, port: 0 })
  const dom = new JSDOM(await (await fetch(url)).text(), { runScripts: 'outside-only', url })
  dom.window.fetch = path => fetch(new URL(path, url))
  try {
    for (const name of ['render.js', 'overview.js', 'dashboard.js']) {
      runInContext(await (await fetch(`${url}/assets/${name}`)).text(), dom.getInternalVMContext())
    }
    await idle(dom)
    const doc = dom.window.document, date = doc.querySelector('#date')
    date.value = '2026-10-26'
    date.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelector('.row .fail').textContent).toBe('1')
    doc.querySelector('[data-stream="rtt"]').click()
    expect(doc.querySelector('#detail-rtt').textContent).toContain('SYN-FAILED')
    expect(doc.querySelector('#detail-rtt').textContent).toContain('retained failure')
    expect(doc.querySelector('#detail-rtt').textContent).not.toContain('NEXT-DAY')
    const search = doc.querySelector('#search')
    search.value = 'no-match'
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelector('#selected-items').textContent).toContain('No timed records match')
    expect(doc.querySelector('.row .fail').textContent).toBe('1')
    doc.querySelector('[data-stream="rtt"]').click()
    expect(doc.querySelector('#detail-rtt').textContent).not.toContain('SYN-FAILED')
    search.value = ''
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    await idle(dom)
    date.value = '2026-10-27'
    date.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    expect(doc.querySelector('.row .fail').textContent).toBe('unavailable')
    doc.querySelector('[data-stream="rtt"]').click()
    expect(doc.querySelector('#detail-rtt').textContent).not.toContain('SYN-FAILED')
    expect(doc.querySelector('#detail-rtt').textContent).not.toContain('NEXT-DAY')
  } finally { dom.window.close(); await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }) }
})

it('deduplicates a frozen detail already represented by a timed top-level item', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'alignment-daily-duplicate-')))
  const event = { id: 'SYN-FAILED', key: 'SYN-FAILED', stream: 'rtt', kind: 'verification', eventTime: '2026-10-26T01:00:00Z', outcome: 'failed', reason: 'retained failure', metadata: {} }
  const bytes = JSON.stringify({ schema: 'qa-progress-daily/v1', observedAt: '2026-10-26T04:00:00Z', sourceRef: 'frozen-daily',
    window: { start: '2026-10-26T00:00:00+08:00', end: '2026-10-27T00:00:00+08:00' }, items: [event],
    streams: [{ id: 'rtt', state: 'complete', handled: 1, succeeded: 0, failed: 1, blocked: 0, quality: 'Frozen daily report',
      details: [{ time: event.eventTime, item: event.key, outcome: event.outcome, reason: event.reason }] }] })
  writeFileSync(join(root, 'daily.json'), bytes)
  const dbPath = join(root, 'review.sqlite')
  await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [
    { id: 'frozen-daily', type: 'daily-report', path: 'daily.json', sha256: sha256(bytes) }] } })
  const { server, url } = await startServer({ root, dbPath, port: 0 })
  const dom = new JSDOM(await (await fetch(url)).text(), { runScripts: 'outside-only', url })
  dom.window.fetch = path => fetch(new URL(path, url))
  try {
    for (const name of ['render.js', 'overview.js', 'dashboard.js']) {
      runInContext(await (await fetch(`${url}/assets/${name}`)).text(), dom.getInternalVMContext())
    }
    await idle(dom)
    const doc = dom.window.document, date = doc.querySelector('#date')
    date.value = '2026-10-26'
    date.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    await idle(dom)
    doc.querySelector('[data-stream="rtt"]').click()
    expect(doc.querySelectorAll('#detail-rtt .key')).toHaveLength(1)
    expect(doc.querySelector('#detail-rtt .key').textContent).toBe('SYN-FAILED')
  } finally { dom.window.close(); await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }) }
})
