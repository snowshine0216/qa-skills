import { it, expect } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { fixture, providerPackage, issue, eventId } from './fixtures/provider.mjs'
import { startRequest, post, settled } from '../sync/fixtures/local.mjs'

const request = { window: calendarRange('2026-10-27', '2026-10-27') }
const read = f => readRttSource({ root: f.root, captured: captureRtt(f.rtt), rtt: f.rtt, request })

it.each(['mixed', 'all-invalid'])('%s acquisition exposes original member locators and durable partial Retry', async kind => {
  const invalid = issue(undefined, 'pass', '43', 'invalid key')
  const f = fixture(providerPackage(kind === 'mixed' ? [issue(), invalid] : [invalid]))
  let running
  try {
    const result = await read(f)
    const expected = [{ sourceId: 'ai-verify-pass', index: kind === 'mixed' ? 1 : 0, code: 'INVALID_ISSUE_SHAPE' }]
    expect.soft(result.partial).toBe(true)
    expect.soft(result.receipt.rejectedMembers).toEqual(expected)
    expect.soft(result.receipt.rejectedItems).toBe(1)
    expect.soft(result.receipt.gaps).toContainEqual({ code: 'members-quarantined', count: 1,
      action: 'Inspect quarantined member ordinals in this receipt.' })
    expect(result.receipt.acquisition[0].rejectedMembers).toEqual(expected)
    expect(result.receipt.recordIds).toEqual(kind === 'mixed' ? [eventId('e2')] : [])
    // Baseline hashes observed in the pre-edit RED run: receipt projection must not reseal inputs.
    expect(result.receipt.source.sha256).toBe(kind === 'mixed'
      ? 'dbd864c26a5db20f9f14f05179174aa47e6feffc4384bb2ef741002dec8fcad4'
      : '09b92ec3fb22dc509ee3c81bd32c5ac811cfdb38af09c58026866ebdce1cedc7')
    const original = readFileSync(join(f.root, result.receipt.source.path), 'utf8')
    expect(JSON.parse(original).sources[0].search.issues.at(-1).key).toBe('invalid key')
    running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
    await post(running.url, '/api/sync-attempts', startRequest())
    const [parent] = await settled(running.url)
    expect.soft(parent.state).toBe('partial')
    expect.soft(parent.sources[0]).toMatchObject({ state: 'partial', receipt: {
      retryable: true, rejectedItems: 1, rejectedMembers: expected,
      reason: kind === 'mixed' ? 'MEMBERS_QUARANTINED' : 'NO_USABLE_RECORDS', source: result.receipt.source } })
    const calendar = await (await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
    expect(calendar.span.rtt.components).toEqual({ passed: kind === 'mixed' ? 1 : 0, failed: 0, blocked: 0 })
    expect(calendar.span.rtt.recordIds).toEqual(kind === 'mixed' ? [eventId('e2')] : [])
    expect(calendar.rtt.completeTotal).toBeNull()
    const retry = await post(running.url, '/api/sync-retries', { mutationId: 'retry-quarantined',
      parentAttemptId: parent.attemptId, expectedRevision: parent.revision })
    expect.soft(retry.status).toBe(202)
    if (retry.status === 202) {
      const [child] = await settled(running.url)
      expect(child.state).toBe('partial')
      expect(child.sources[0].receipt.rejectedMembers).toEqual(expected)
      expect(child.sources[0].receipt.source).toEqual(result.receipt.source)
    }
    expect(readFileSync(join(f.root, result.receipt.source.path), 'utf8')).toBe(original)
  } finally {
    if (running) await new Promise(resolve => running.server.close(resolve))
    rmSync(f.root, { recursive: true, force: true })
  }
})

it('counts rejection occurrences across selectors and pages without payloads or renumbering', async () => {
  const invalid = issue(undefined, 'pass', '43', 'invalid key')
  const pkg = providerPackage([issue(), invalid])
  pkg.search[0].pages[0].response.nextPageToken = 'last'
  pkg.search[0].pages.push({ token: 'last', response: { issues: [invalid] } })
  pkg.search[1].pages[0].response.issues = [invalid]
  const f = fixture(pkg)
  try {
    const result = await read(f)
    expect(result.receipt.rejectedMembers).toEqual([
      { sourceId: 'ai-verify-pass', index: 1, code: 'INVALID_ISSUE_SHAPE' },
      { sourceId: 'ai-verify-pass', index: 2, code: 'INVALID_ISSUE_SHAPE' },
      { sourceId: 'ai-verify-failed', index: 0, code: 'INVALID_ISSUE_SHAPE' },
    ])
    expect(result.receipt.rejectedItems).toBe(3)
    expect(result.receipt.recordIds).toEqual([eventId('e2')])
    expect(result.receipt.gaps.map(gap => gap.code)).toEqual(expect.arrayContaining([
      'current-state-only', 'permission-population-unproven', 'members-quarantined']))
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it.each(['valid', 'empty', 'missing-id', 'invalid-clock', 'label-conflict', 'unknown-reason'])(
  '%s complete traversal is not structural quarantine or a new acquisition Retry', async kind => {
    const item = issue()
    if (kind === 'missing-id') { delete item.id; delete item.self }
    if (kind === 'invalid-clock') item.fields.comment.comments[0].created = 'not-a-clock'
    if (kind === 'label-conflict') item.fields.labels.push('ai-verify-blocked')
    if (kind === 'unknown-reason') {
      item.fields.labels = ['ai-verify-failed']
      item.fields.comment.comments[0].body = 'ai-verify: failed unfamiliar — retained unknown reason'
    }
    const f = fixture(providerPackage(kind === 'empty' ? [] : [item]))
    let running
    try {
      const result = await read(f)
      expect(result.partial).toBe(false)
      expect(result.receipt.rejectedMembers).toEqual([])
      expect(result.receipt.rejectedItems).toBe(0)
      expect(result.receipt.retainedItems).toBe(kind === 'empty' ? 0 : 1)
      if (kind === 'invalid-clock') expect(result.receipt.untimedIds).toHaveLength(1)
      running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
      await post(running.url, '/api/sync-attempts', startRequest())
      const [attempt] = await settled(running.url)
      expect(attempt.state).toBe('succeeded')
      expect(attempt.sources[0].receipt.retryable).toBe(false)
      const calendar = await (await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
      expect(calendar.rtt.completeTotal).toBeNull()
      if (kind === 'unknown-reason') expect(calendar.span.rtt.components.failed).toBe(1)
    } finally {
      if (running) await new Promise(resolve => running.server.close(resolve))
      rmSync(f.root, { recursive: true, force: true })
    }
  })

it.each(['search', 'enrichment'])('retains %s failure priority alongside structural quarantine', async kind => {
  const pkg = providerPackage([issue(), issue(undefined, 'pass', '43', 'invalid key')])
  if (kind === 'search') pkg.search[1].pages = [{ token: null, error: { status: 503 } }]
  else pkg.changelog = {}
  const f = fixture(pkg)
  try {
    const result = await read(f)
    expect(result.partial).toBe(true)
    expect(result.receipt.reason).toBe(kind === 'search' ? 'RTT_SEARCH_INCOMPLETE' : 'RTT_ENRICHMENT_INCOMPLETE')
    expect(result.receipt.rejectedItems).toBe(1)
    expect(result.receipt.acquisition[0].rejectedMembers).toEqual(result.receipt.rejectedMembers)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
