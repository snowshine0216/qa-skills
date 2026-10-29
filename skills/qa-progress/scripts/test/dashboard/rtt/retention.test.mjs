import { it, expect } from 'vitest'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'
import { fixture, providerPackage, issue, comment, eventId } from './fixtures/provider.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { correctRetainedRecord, clearRetainedCorrection, listRetainedRecords } from '../../../lib/dashboard/record-store.mjs'

export function replace(f, value, observedAt) {
  const bytes = JSON.stringify(value), hash = sha256(bytes), path = `provider-${hash}.json`
  writeFileSync(join(f.root, path), bytes)
  Object.assign(f.rtt, { package: { path, sha256: hash }, observedAt })
}
async function sync(url, mutationId) {
  expect((await post(url, '/api/sync-attempts', startRequest({ mutationId }))).status).toBe(202)
  const attempts = await settled(url)
  expect(attempts[0].state).toBe('succeeded')
}
const calendar = async (url, start = '26', end = '27') =>
  (await fetch(`${url}/api/calendar?start=2026-10-${start}&end=2026-10-${end}`)).json()
const correction = (f, id, value, mutationId) => correctRetainedRecord({ dbPath: f.appDbPath,
  recordId: eventId(id), expectedRevision: listRetainedRecords({ dbPath: f.appDbPath }).find(record => record.id === eventId(id)).revision,
  mutationId, value, reason: 'Synthetic acceptance owner correction' })

it('ONE selected-range winner drives span, every day and reason; corrections stay on their original event', async () => {
  const f = fixture(providerPackage([issue([comment('e1', '26', 'failed', 'fix-not-working — first')], 'failed')]))
  let running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    await sync(running.url, 'e1')
    replace(f, providerPackage([issue([comment('e2', '27', 'pass', 'not-reproducible — second')])]), '2026-10-29T01:00:00Z')
    await sync(running.url, 'e2')
    replace(f, providerPackage([issue([comment('e3', '28', 'blocked', 'env-down — outside')], 'blocked')]), '2026-10-29T02:00:00Z')
    await sync(running.url, 'e3')
    const both = await calendar(running.url)
    expect(both.span.rtt).toMatchObject({ retainedCount: 1, components: { passed: 1, failed: 0, blocked: 0 }, notReproducible: 1 })
    expect(both.days.map(day => day.rtt.recordIds)).toEqual([[], [eventId('e2')]])
    expect(both.rtt.details.map(event => [event.recordId, event.selection])).toEqual(expect.arrayContaining([
      [eventId('e1'), 'earlier-in-range'], [eventId('e2'), 'selected'], [eventId('e3'), 'outside-range']]))
    expect((await calendar(running.url, '26', '26')).span.rtt.components.failed).toBe(1)
    expect((await calendar(running.url, '27', '27')).span.rtt.recordIds).toEqual([eventId('e2')])
    correction(f, 'e1', 'ai-verify-pass', 'correct-e1')
    expect((await calendar(running.url)).span.rtt.recordIds).toEqual([eventId('e2')])
    correction(f, 'e2', 'ai-verify-blocked', 'correct-e2')
    const corrected = await calendar(running.url)
    expect(corrected.span.rtt.components).toEqual({ passed: 0, failed: 0, blocked: 1 })
    expect(corrected.span.rtt.recordIds).toEqual([eventId('e2')])
    expect(corrected.rtt.selectedIssues[0].eventTime).toBe('2026-10-27T02:00:00.000Z')
    expect(corrected.days[1].rtt.reasons[0]).toMatchObject({ outcome: 'blocked', recordIds: [eventId('e2')] })
    await new Promise(resolve => running.server.close(resolve))
    running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
    expect((await calendar(running.url)).span.rtt.components.blocked).toBe(1)
    const record = listRetainedRecords({ dbPath: f.appDbPath }).find(record => record.id === eventId('e2'))
    clearRetainedCorrection({ dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision,
      mutationId: 'clear-e2', reason: 'Restore selected raw source' })
    expect((await calendar(running.url)).span.rtt.components.passed).toBe(1)
    expect((await calendar(running.url, '26', '26')).span.rtt.components.passed).toBe(1)
  } finally { await new Promise(resolve => running.server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})

it('retains A→B→A material original edits across shared transactions, correction, clear and reopen', async () => {
  const f = fixture()
  let running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    await sync(running.url, 'A')
    correction(f, 'e2', 'ai-verify-pass', 'owner')
    replace(f, providerPackage([issue([comment('e2', '27', 'blocked', 'env-down — edited')], 'blocked')]), '2026-10-29T01:00:00Z')
    await sync(running.url, 'B')
    let record = listRetainedRecords({ dbPath: f.appDbPath })[0]
    expect(record).toMatchObject({ rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass', eventTime: null,
      conflict: { active: true }, eligibility: { state: 'excluded', code: 'VERIFICATION_COMMENT_EDITED' } })
    replace(f, providerPackage([issue()]), '2026-10-29T02:00:00Z')
    await sync(running.url, 'A-again')
    await new Promise(resolve => running.server.close(resolve))
    running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
    const result = await calendar(running.url)
    expect(result.span.rtt.retainedCount).toBe(0)
    expect(result.rtt.details.every(event => event.eventTime === null)).toBe(true)
    expect(result.rtt.details).toHaveLength(3)
    expect(result.rtt.details.flatMap(event => event.gaps).some(gap => gap.code === 'verification-comment-edited')).toBe(true)
    record = listRetainedRecords({ dbPath: f.appDbPath })[0]
    expect(record.sourceRevisions).toHaveLength(3)
    expect(record.history).toHaveLength(1)
    clearRetainedCorrection({ dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision,
      mutationId: 'clear-edited', reason: 'Clear cannot manufacture time proof' })
    expect((await calendar(running.url)).span.rtt.retainedCount).toBe(0)
  } finally { await new Promise(resolve => running.server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})
