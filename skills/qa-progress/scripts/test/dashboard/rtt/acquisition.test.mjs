import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { fixture, providerPackage, issue, comment, eventId } from './fixtures/provider.mjs'
import { startRequest, post, settled } from '../sync/fixtures/local.mjs'
const request = { window: calendarRange('2026-10-27', '2026-10-27') }

it('reads terminal search pages and comment101 through the real shared Sync/API path', async () => {
  const item = issue()
  item.fields.comment.total = 101
  const pkg = providerPackage([])
  pkg.search[0].pages = [{ token: null, response: { issues: [item], nextPageToken: 'last' } },
    { token: 'last', response: { issues: [item] } }]
  pkg.comments = { 'OLD-1': { pages: [{ startAt: 0, response: { startAt: 0, total: 101,
    comments: Array.from({ length: 100 }, (_, n) => ({ id: 'unrelated' + n, body: 'Unrelated original' })) } },
  { startAt: 100, response: { startAt: 100, total: 101, comments: [comment('final101', '27', 'pass', 'not-reproducible — last page')] } }] } }
  pkg.changelog = { 'OLD-1': { values: [] } }
  const f = fixture(pkg)
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    await post(running.url, '/api/sync-attempts', startRequest())
    const [attempt] = await settled(running.url)
    expect(attempt.state).toBe('succeeded')
    const result = await (await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
    expect(result.span.rtt.recordIds).toEqual([eventId('final101')])
    expect(result.span.rtt.notReproducible).toBe(1)
    expect(result.rtt.selectedIssues[0].originals[0].comments.entries).toHaveLength(101)
    expect(result.rtt.selectedIssues[0].originals[0].comments.pages).toHaveLength(2)
  } finally { await new Promise(resolve => running.server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})
it.each(['zero', 'search-failed', 'comment-failed'])('retains honest %s scope and read outcome without complete-empty', async kind => {
  const pkg = providerPackage(kind === 'zero' ? [] : [issue()])
  if (kind === 'search-failed') pkg.search[0].pages = [{ token: null, error: { status: 503 } }]
  if (kind === 'comment-failed') { pkg.search[0].pages[0].response.issues[0].fields.comment.total = 101; pkg.comments = {} }
  const f = fixture(pkg)
  try {
    const result = await readRttSource({ root: f.root, captured: captureRtt(f.rtt), rtt: f.rtt, request })
    expect(result.source.coverage[0].historicalCoverage).toBe('partial')
    expect(result.receipt.actualWindow).toBeNull()
    expect(result.receipt.requestedWindow).toEqual(request.window)
    expect(Boolean(result.partial)).toBe(kind !== 'zero')
    if (kind === 'zero') expect(result.source.items).toEqual([])
    if (kind === 'comment-failed') expect(result.source.items[0].eventTime).toBeNull()
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
