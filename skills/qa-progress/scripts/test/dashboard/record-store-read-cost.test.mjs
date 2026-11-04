import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { localFixture, localSource, catalog, member, startRequest } from './sync/fixtures/local.mjs'
import { createSyncExecutor } from '../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../lib/dashboard/record-store.mjs'

const cleanup = []
afterEach(() => { vi.restoreAllMocks(); for (const close of cleanup.splice(0).reverse()) close() })

async function retained(count) {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  const members = Array.from({ length: count }, (_, index) => member(String(1000 + index)))
  catalog(fixture, [localSource(fixture, 'bulk', members)])
  const executor = createSyncExecutor(fixture)
  cleanup.push(() => executor.close())
  executor.start(startRequest())
  for (let tries = 0; tries < 200 && executor.list().some(attempt => ['queued', 'running'].includes(attempt.state)); tries += 1) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  return fixture
}
// Observes, without replacing, every statement prepared against the envelope and sync-run tables during one read.
function sharedTableReads(fixture) {
  const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare')
  const evidence = readCalendarEvidence({ dbPath: fixture.appDbPath })
  const sql = prepare.mock.calls.map(([statement]) => statement)
  prepare.mockRestore()
  return { evidence, envelopes: sql.filter(text => /FROM retained_source_envelopes/.test(text)).length,
    runs: sql.filter(text => /FROM sync_source_runs/.test(text)).length }
}

it('reads shared source envelopes and sync runs once per snapshot, not once per retained record', async () => {
  const small = sharedTableReads(await retained(2))
  const large = sharedTableReads(await retained(12))
  expect(small.evidence.records).toHaveLength(2)
  expect(large.evidence.records).toHaveLength(12)
  expect(large.envelopes).toBe(small.envelopes)
  expect(large.runs).toBe(small.runs)
})
