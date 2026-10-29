import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { fixture, providerPackage, issue, comment, eventId } from './fixtures/provider.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { listRetainedRecords, correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'

it('fresh process reads retained originals and owner corrections independently of the disposable index', async () => {
  const f = fixture(providerPackage([issue([comment('e2', '27', 'failed')], 'failed')]))
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    await post(running.url, '/api/sync-attempts', startRequest()); await settled(running.url)
    const record = listRetainedRecords({ dbPath: f.appDbPath })[0]
    correctRetainedRecord({ dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision,
      mutationId: 'fresh-process-owner', value: 'ai-verify-pass', reason: 'Synthetic owner proof' })
    rmSync(f.dbPath, { force: true })
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('./fixtures/reopen.mjs', import.meta.url)), f.appDbPath],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    const result = JSON.parse(output)
    expect(result.span.rtt.recordIds).toEqual([eventId('e2')])
    expect(result.span.rtt.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
    expect(result.rtt.selectedIssues[0].originals[0].comments.entries[0].body).toBe('ai-verify: failed')
  } finally { await new Promise(resolve => running.server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 5000)

it('fresh process cannot forget the middle original of A→B→A or use its surviving correction as clock proof', async () => {
  const { writeFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { sha256 } = await import('../../../lib/dashboard/source.mjs')
  const { captureRtt } = await import('../../../lib/dashboard/rtt/capability.mjs')
  const { readRttSource } = await import('../../../lib/dashboard/rtt/evidence.mjs')
  const { admitApplicationRecords } = await import('../../../lib/dashboard/record-store.mjs')
  const { calendarRange } = await import('../../../lib/dashboard/calendar/dates.mjs')
  const f = fixture()
  try {
    for (const [n, label] of ['pass', 'blocked', 'pass'].entries()) {
      const bytes = JSON.stringify(providerPackage([issue([comment('e2', '27', label)], label)]))
      const path = `fresh-${n}.json`
      writeFileSync(join(f.root, path), bytes)
      Object.assign(f.rtt, { package: { path, sha256: sha256(bytes) }, observedAt: `2026-10-29T0${n}:00:00Z` })
      const result = await readRttSource({ root: f.root, rtt: f.rtt, captured: captureRtt(f.rtt),
        request: { window: calendarRange('2026-10-26', '2026-10-27') } })
      await admitApplicationRecords({ root: f.root, dbPath: f.appDbPath,
        sources: [{ ...result.receipt.source, type: 'rtt-verification-evidence' }] })
      if (n === 0) correctRetainedRecord({ dbPath: f.appDbPath, recordId: eventId('e2'), expectedRevision: 1,
        mutationId: 'retained-A-owner', value: 'ai-verify-pass', reason: 'Cannot time a changed assertion' })
    }
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('./fixtures/reopen.mjs', import.meta.url)), f.appDbPath],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    const result = JSON.parse(output)
    expect(result.span.rtt.retainedCount).toBe(0)
    expect(result.rtt.details).toHaveLength(3)
    expect(result.rtt.details.every(event => event.eventTime === null && event.effectiveOutcome === 'pass')).toBe(true)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 5000)
