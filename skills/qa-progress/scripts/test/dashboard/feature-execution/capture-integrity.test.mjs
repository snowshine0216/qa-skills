import { sha256 } from '../../../lib/dashboard/source.mjs'
import { afterEach, expect, test } from 'vitest'
import { dirname, join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { admitSources } from '../../../lib/dashboard/index.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('retained native replay rejects a newly present companion absent from its sealed consumed-input inventory', async () => {
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  writeRun(fixture.plansRoot, { start: '2026-10-27 23:55' })
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature } })
  cleanup.push(executor.close); executor.start(request()); await settle(executor)
  const source = readCalendarEvidence({ dbPath: fixture.appDbPath }).sources[0]
  const report = source.envelope.inputs.find(input => input.path.endsWith('test-results.md'))
  writeFileSync(join(fixture.root, dirname(report.path), 'run-context.json'), JSON.stringify({ parentCampaignRun: 'parent' }))
  const result = await admitSources(fixture.root, [{ id: source.id, type: source.envelope.type, path: source.path, sha256: source.sha256 }])
  expect(result.accepted).toHaveLength(0)
  expect(result.rejected[0].code).toBe('FEATURE_CAPTURE_INVENTORY_MISMATCH')
})

test('a retained descriptor cannot replace the captured native observation clock with caller metadata', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  const e = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature } }); cleanup.push(e.close)
  e.start(request()); await settle(e)
  const s = readCalendarEvidence({ dbPath: f.appDbPath }).sources[0]
  const result = await admitSources(f.root, [{ id: s.id, type: s.envelope.type, path: s.path, sha256: s.sha256, observedAt: '2099-01-01T00:00:00Z' }])
  expect(result.accepted).toEqual([])
  expect(result.rejected[0].code).toBe('FEATURE_CAPTURE_INVALID')
})
test('a modified cache pointer cannot substitute another valid native capture for the captured request', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55' })
  const a = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature } }); cleanup.push(a.close)
  a.start(request('namespace-a')); await settle(a)
  const otherRoot = join(f.root, 'other-native')
  writeRun(otherRoot, { start: '2026-10-27 23:55', state: '**paused**: other namespace' })
  const b = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: { root: otherRoot } } }); cleanup.push(b.close)
  b.start(request('namespace-b')); await settle(b)
  const sources = readCalendarEvidence({ dbPath: f.appDbPath }).sources
  const other = sources.find(source => source.envelope.featureEvidence.namespace === otherRoot)
  const cache = join(f.root, 'output/qa-progress/dashboard/feature-execution', `last-${sha256(f.plansRoot)}.json`)
  const pointer = JSON.parse(readFileSync(cache, 'utf8'))
  writeFileSync(cache, JSON.stringify({ ...pointer, descriptor: { id: other.id, type: other.envelope.type, path: other.path, sha256: other.sha256 } }))
  a.start(request('substitution-attempt'))
  const done = await settle(a)
  expect(done.state).toBe('failed')
  expect(done.sources[0].receipt.reason).toBe('FEATURE_CAPTURE_CONFLICT')
})
