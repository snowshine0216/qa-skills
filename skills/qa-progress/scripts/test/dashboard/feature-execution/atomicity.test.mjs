import { afterEach, expect, test } from 'vitest'
import { startAttempt } from '../../../lib/dashboard/sync/start.mjs'
import { markRunning, completeSource } from '../../../lib/dashboard/sync/transition.mjs'
import { registerExecutor, closeExecutor } from '../../../lib/dashboard/sync/owner.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { readFeatureSource } from '../../../lib/dashboard/feature-execution/acquire.mjs'
import { nativeFixture, writeRun, request } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('actual captured native source, records and terminal receipt roll back together; exact terminal replay is idempotent', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  const context = { root: f.root, dbPath: f.appDbPath, executorId: 'feature-atomic', clock: () => '2026-10-30T00:00:00Z',
    feature: f.feature, rtt: null, github: null, rca: null }
  registerExecutor(context); cleanup.push(() => closeExecutor(context))
  const attempt = startAttempt(context, request()).attempt
  const captured = attempt.request.requestedSources[0]
  const row = markRunning(context, attempt.attemptId, captured.sourceKey)
  const result = await readFeatureSource({ ...context, captured, request: attempt.request })
  const operation = { attemptId: attempt.attemptId, sourceKey: captured.sourceKey, expectedRevision: row.revision,
    state: 'succeeded', source: result.source, receipt: result.receipt }
  expect(() => completeSource({ ...context, fault: () => { throw new Error('INJECTED_ROLLBACK') } }, operation)).toThrow('INJECTED_ROLLBACK')
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).records).toEqual([])
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toEqual([])
  const saved = completeSource(context, operation)
  expect(completeSource(context, operation)).toEqual(saved)
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  expect(evidence.records.filter(record => record.kind === 'feature-execution')).toHaveLength(1)
  expect(evidence.records.filter(record => record.kind === 'feature-candidate')).toHaveLength(1)
  expect(evidence.records.find(record => record.kind === 'feature-execution').sourceRevisions).toHaveLength(1)
  expect(evidence.featureRead.state).toBe('succeeded')
})
