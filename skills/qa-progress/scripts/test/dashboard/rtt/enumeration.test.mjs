import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enumerationFixture, repeatedPackage } from './fixtures/enumeration.mjs'
import { localSource } from '../sync/fixtures/local.mjs'
import { eventId, site } from './fixtures/provider.mjs'
import { listRetainedRecords, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

it.each([{ closed: false }, { closed: true }, { closed: true, reverse: true }])(
  'admits independently owned earlier comments before selecting one issue per range: %j', async options => {
    const f = await enumerationFixture(options)
    try {
      expect(f.acquired.partial).toBe(false)
      expect(listRetainedRecords({ dbPath: f.appDbPath }).map(record => record.id).sort()).toEqual(
        (options.closed ? ['e1', 'e2', 'e3'] : ['e1', 'e2']).map(eventId))
      for (const [start, end, winner, outcome, code] of [
        ['25', '25', 'e1', 'failed', 'fix-not-working'], ['26', '26', 'e2', 'failed', 'regression-found'],
        ['25', '26', 'e2', 'failed', 'regression-found'],
        ...(options.closed ? [['25', '27', 'e3', 'pass', 'not-reproducible']] : []),
      ]) {
        const view = f.query(start, end), selected = view.rtt.selectedIssues[0]
        expect(view.span.rtt.retainedCount).toBe(1)
        expect(view.span.rtt.recordIds).toEqual([eventId(winner)])
        expect(selected).toMatchObject({ eventId: eventId(winner), recordId: eventId(winner), outcome, code })
        expect(view.span.rtt.reasons[0]).toMatchObject({ outcome, code, count: 1, eventIds: [eventId(winner)] })
        expect(view.days.reduce((sum, day) => sum + day.rtt.retainedCount, 0)).toBe(1)
        expect(view.rtt.completeTotal).toBeNull()
        // D6: the complete current-label read proves these days, so the span rate is defined.
        expect(view.span.rtt.rate).toBe(outcome === 'pass' ? 1 : 0)
        expect(view.sources.every(source => source.qualification.status !== 'complete')).toBe(true)
      }
      const earlier = f.query(), e1 = earlier.rtt.selectedIssues[0]
      expect(e1.note).toBe('E1 original')
      expect(e1.original.comments.entries.map(comment => comment.id).sort()).toEqual(options.closed ? ['e1', 'e2', 'e3'] : ['e1', 'e2'])
      expect(earlier.rtt.details.filter(event => event.eventId !== eventId('e1')).every(event => event.selection === 'outside-range')).toBe(true)
      const before = listRetainedRecords({ dbPath: f.appDbPath })
      await f.admit(); expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual(before)
    } finally { f.close() }
  })

it('correction, refresh, clear and retained reopen keep E1 and existing E2 owners independent', async () => {
  const f = await enumerationFixture({ closed: true })
  try {
    const originalBytes = readFileSync(join(f.root, f.acquired.source.path))
    const correct = (id, value) => correctRetainedRecord({ dbPath: f.appDbPath, recordId: eventId(id),
      expectedRevision: f.record(eventId(id)).revision, mutationId: `correct-${id}`, value, reason: `Only ${id} original owner` })
    correct('e2', 'ai-verify-blocked')
    const e2 = f.record(eventId('e2')), e3 = f.record(eventId('e3'))
    correct('e1', 'ai-verify-pass')
    expect(f.query().span.rtt.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
    expect(f.query('26').span.rtt.components.blocked).toBe(1)
    expect(f.query('27').span.rtt.components.passed).toBe(1)
    await f.admit()
    expect(f.query().rtt.selectedIssues[0].effective.ownerRecordId).toBe(eventId('e1'))
    expect(f.record(eventId('e2'))).toEqual(e2)
    expect(f.record(eventId('e3'))).toEqual(e3)
    const reopen = () => JSON.parse(execFileSync(process.execPath,
      [fileURLToPath(new URL('./fixtures/enumeration-reopen.mjs', import.meta.url)), f.appDbPath],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))
    expect(reopen().views.map(view => view.span.rtt.components)).toEqual([
      { passed: 1, failed: 0, blocked: 0 }, { passed: 0, failed: 0, blocked: 1 }, { passed: 1, failed: 0, blocked: 0 }])
    const record = f.record(eventId('e1'))
    expect(record.history).toHaveLength(1)
    clearRetainedCorrection({ dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision,
      mutationId: 'clear-e1', reason: 'Restore E1 original only' })
    expect(f.query().span.rtt.components.failed).toBe(1)
    expect(f.record(eventId('e1')).history).toHaveLength(2)
    expect(f.record(eventId('e2'))).toEqual(e2)
    expect(f.record(eventId('e3'))).toEqual(e3)
    expect(reopen().records).toEqual(listRetainedRecords({ dbPath: f.appDbPath }))
    expect(reopen().views[0].span.rtt.components.failed).toBe(1)
    expect(readFileSync(join(f.root, f.acquired.source.path))).toEqual(originalBytes)
  } finally { f.close() }
}, 65000)


it('overlapping selectors, key aliases and refreshed reversed comments deduplicate events and revisions', async () => {
  const f = await enumerationFixture({ closed: true })
  try {
    const pkg = repeatedPackage({ closed: true, reverse: true, alias: true })
    pkg.search[1].pages[0].response.issues = structuredClone(pkg.search[0].pages[0].response.issues)
    const duplicate = await f.acquire(pkg, '2026-10-30T00:00:00Z')
    await f.admit([duplicate.source])
    const records = listRetainedRecords({ dbPath: f.appDbPath })
    expect(records.map(record => record.id).sort()).toEqual(['e1', 'e2', 'e3'].map(eventId))
    expect(f.query().rtt.selectedIssues).toHaveLength(1)
    expect(f.query().rtt.selectedIssues[0].identity.aliases.map(alias => alias.key).sort()).toEqual(['NEW-2', 'OLD-1'])
    expect(f.query('25', '27').span.rtt.recordIds).toEqual([eventId('e3')])
    await f.admit([duplicate.source]); expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual(records)
  } finally { f.close() }
})

it('normalized changes bind to the declared original comment and never steal E2 ownership or clock', async () => {
  const f = await enumerationFixture({ closed: true })
  try {
    const normalized = (id, eventTime) => localSource(f, id, [{ id: eventId('e1'), key: 'OLD-1', stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-blocked', code: 'env-down', note: 'E1 normalized', eventTime,
      observedAt: '2026-11-01T00:00:00Z', metadata: { provider: site, issueId: '42' } }],
    { inputs: [{ path: f.acquired.source.path, sha256: f.acquired.source.sha256 }] })
    const e2 = f.record(eventId('e2')), e3 = f.record(eventId('e3'))
    await f.admit([normalized('bound-e1', '2026-10-25T02:00:00.000Z')])
    expect(f.query().rtt.selectedIssues[0]).toMatchObject({ outcome: 'blocked', code: 'env-down', recordId: eventId('e1') })
    expect(f.record(eventId('e2'))).toEqual(e2)
    expect(f.record(eventId('e3'))).toEqual(e3)
    await f.admit([normalized('wrong-e2-clock', '2026-10-26T02:00:00.000Z')])
    expect(f.query().span.rtt.retainedCount).toBe(0)
    // E1 now asserts a conflicting Oct26 clock, so E2 cannot cure the issue's ambiguity.
    expect(f.query('26').span.rtt.retainedCount).toBe(0)
    expect(f.record(eventId('e2'))).toEqual(e2)
    expect(f.query('27').span.rtt.retainedCount).toBe(0)
    expect(f.query('27').rtt.gaps.map(gap => gap.code)).toContain('latest-verification-unproven')
    expect(f.record(eventId('e3'))).toEqual(e3)
  } finally { f.close() }
})
