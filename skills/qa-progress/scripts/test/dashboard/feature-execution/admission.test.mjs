import { afterEach, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectFeatureRange } from '../../../lib/dashboard/feature-execution/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { registerSources } from '../../../lib/dashboard/registry.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('a generic normalized Feature object and copied descriptor metadata cannot appoint native execution authority or replace its record', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  const e = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature } }); cleanup.push(e.close)
  e.start(request()); await settle(e)
  const native = readCalendarEvidence({ dbPath: f.appDbPath }).records.find(record => record.kind === 'feature-execution')
  const item = { ...native.sourceRevisions[0].item, id: 'generic-feature-copy' }
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'generic.json', observedAt: '2026-11-01T00:00:00Z', items: [item] })
  writeFileSync(join(f.root, 'generic.json'), bytes)
  const descriptor = { id: 'generic-copy', type: 'item-snapshot', path: 'generic.json', sha256: sha256(bytes),
    featureEvidence: { schema: 'qa-progress-feature-capture/v1', recordIds: [item.id] } }
  expect((await admitApplicationRecords({ root: f.root, dbPath: f.appDbPath, sources: [descriptor] })).accepted).toBe(1)
  const view = projectFeatureRange({ ...readCalendarEvidence({ dbPath: f.appDbPath }), range: calendarRange('2026-10-27', '2026-10-27') })
  expect(view.span.runs.eligible).toBe(1)
  expect(view.span.exclusions.some(gap => gap.code === 'FEATURE_NATIVE_CAPTURE_REQUIRED')).toBe(true)
  const collision = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'collision.json', observedAt: '2026-11-01T00:00:00Z',
    items: [{ id: native.id, key: 'forged', stream: 'rtt', kind: 'verification', outcome: 'ai-verify-pass' }] })
  writeFileSync(join(f.root, 'collision.json'), collision)
  await expect(admitApplicationRecords({ root: f.root, dbPath: f.appDbPath, sources: [{ id: 'collision', type: 'item-snapshot', path: 'collision.json', sha256: sha256(collision) }] })).rejects.toThrow('FEATURE_DOMAIN_CONFLICT')
})
test('catalog registration validates retained native capture without pre-admission; later Sync is labelled retained replay', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 12:00' })
  const original = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature } }); cleanup.push(original.close)
  original.start(request()); await settle(original)
  const captured = readCalendarEvidence({ dbPath: f.appDbPath }).sources[0]
  const descriptor = { id: captured.id, type: captured.envelope.type, path: captured.path, sha256: captured.sha256 }
  const replayDb = join(f.root, 'replay-metrics.sqlite')
  const replay = createSyncExecutor({ ...f, appDbPath: replayDb, sync: { rtt: null, github: null, rca: null, feature: null } }); cleanup.push(replay.close)
  expect((await registerSources({ root: f.root, sources: [descriptor] })).status).toBe('registered')
  expect(readCalendarEvidence({ dbPath: replayDb }).records).toEqual([])
  replay.start({ ...request('retained-replay'), sourceIds: [descriptor.id] })
  const done = await settle(replay)
  expect(done.state).toBe('succeeded')
  expect(done.sources[0].receipt.adapter).toBe('Retained local evidence')
  expect(readCalendarEvidence({ dbPath: replayDb }).records.map(record => record.kind).sort()).toEqual(['feature-candidate','feature-execution'])
})
