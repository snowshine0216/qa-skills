import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { listRetainedRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { fixture } from './fixtures/provider.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'

it('precommit failure acknowledges no partial records/envelope, then captured retry commits once and index rebuild preserves it', async () => {
  const f = fixture()
  const errors = []
  let injected = true
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt,
    onError: error => errors.push(error.message), fault: point => {
      if (point === 'before-source-commit' && injected) { injected = false; throw Error('INJECTED_RTT_COMMIT') }
    } } })
  let reopened
  try {
    await post(running.url, '/api/sync-attempts', startRequest())
    for (let n = 0; !errors.length && n < 100; n++) await new Promise(resolve => setTimeout(resolve, 10))
    expect(errors).toEqual(['INJECTED_RTT_COMMIT'])
    expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual([])
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toEqual([])
    await new Promise(resolve => running.server.close(resolve))
    reopened = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
    const [interrupted] = await settled(reopened.url)
    expect(interrupted.state).toBe('interrupted')
    expect((await post(reopened.url, '/api/sync-retries', { mutationId: 'retry-after-rollback',
      parentAttemptId: interrupted.attemptId, expectedRevision: interrupted.revision })).status).toBe(202)
    expect((await settled(reopened.url))[0].state).toBe('succeeded')
    const before = readCalendarEvidence({ dbPath: f.appDbPath })
    await rebuildIndex({ root: f.root, dbPath: f.dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1',
      sources: before.sources.map(source => ({ id: source.id, path: source.path, sha256: source.sha256, type: source.envelope.type })) } })
    expect(readCalendarEvidence({ dbPath: f.appDbPath })).toEqual(before)
  } finally {
    if (reopened) await new Promise(resolve => reopened.server.close(resolve))
    else if (running.server.listening) await new Promise(resolve => running.server.close(resolve))
    rmSync(f.root, { recursive: true, force: true })
  }
})
