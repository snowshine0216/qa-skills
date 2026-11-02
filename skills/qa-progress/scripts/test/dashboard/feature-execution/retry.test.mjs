import { afterEach, expect, test } from 'vitest'
import { renameSync } from 'node:fs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
function executor(fixture, extra = {}) {
  const result = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature, ...extra } })
  cleanup.push(result.close); return result
}
test('Retry preserves captured native root and dates across executor configuration and picker changes', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  renameSync(f.plansRoot, `${f.plansRoot}-held`)
  const original = executor(f); original.start(request())
  const failed = await settle(original); expect(failed.state).toBe('failed')
  original.close(); cleanup.pop()
  renameSync(`${f.plansRoot}-held`, f.plansRoot)
  const changed = executor(f, { feature: { root: `${f.plansRoot}-different-config` } })
  changed.start({ mutationId: 'retry-original', parentAttemptId: failed.attemptId, expectedRevision: failed.revision }, true)
  const done = await settle(changed)
  expect(done.state).toBe('succeeded')
  expect(done.request.window).toEqual(failed.request.window)
  expect(done.request.requestedSources[0].descriptor.root).toBe(f.plansRoot)
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).records.map(record => record.kind).sort()).toEqual(['feature-candidate','feature-execution'])
})
test('a superseded late source failure cannot replace the newer native result or current read receipt', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55', state: '**running** (TC-13)' })
  let release, entered
  const gate = new Promise(resolve => { release = resolve })
  const capturing = new Promise(resolve => { entered = resolve })
  let first = true
  const e = executor(f, { feature: { ...f.feature, afterCapture: async () => { if (first) { first = false; entered(); await gate } } } })
  e.start(request('old')); await capturing
  writeRun(f.plansRoot, { start: '2026-10-27 23:55', state: '**finished** 15:12' })
  e.start(request('new'))
  for (let i = 0; i < 100 && ['queued', 'running'].includes(e.list()[0].state); i += 1) await new Promise(resolve => setTimeout(resolve, 10))
  release(); await settle(e)
  expect(e.list().map(attempt => attempt.state)).toEqual(['succeeded', 'superseded'])
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  expect(evidence.featureRead.state).toBe('succeeded')
  expect(evidence.records.find(record => record.kind === 'feature-execution').rawValue.runState).toBe('finished')
})
test('a missing-root failure does not disturb unchanged-content replay identity when the same tree is restored', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  const e = executor(f); e.start(request('good')); await settle(e)
  renameSync(f.plansRoot, `${f.plansRoot}-missing`)
  e.start(request('missing')); const failed = await settle(e)
  expect(failed.state).toBe('failed')
  renameSync(`${f.plansRoot}-missing`, f.plansRoot)
  e.start({ mutationId: 'restored-replay', parentAttemptId: failed.attemptId, expectedRevision: failed.revision }, true)
  expect((await settle(e)).state).toBe('succeeded')
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).records.find(record => record.kind === 'feature-execution').sourceRevisions).toHaveLength(1)
})
