import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { listRetainedRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { fixture, providerPackage, issue } from './fixtures/provider.mjs'
import { catalog, localSource, post, settled, startRequest } from '../sync/fixtures/local.mjs'

const stop = running => new Promise(resolve => running.server.close(resolve))
const mixed = () => fixture(providerPackage([issue(), issue(undefined, 'pass', '43', 'invalid key')]))
const retryBody = (parent, mutationId) => ({ mutationId, parentAttemptId: parent.attemptId, expectedRevision: parent.revision })

it('reopens partial receipts and retries only the original captured RTT unit through failed child and retry-of-retry', async () => {
  const f = mixed()
  catalog(f, [localSource(f, 'independent-success')])
  let localReads = 0
  const sync = { rtt: f.rtt, readSource: input => { localReads++; return readLocalSource(input) } }
  let running = await startServer({ ...f, port: 0, sync })
  try {
    await post(running.url, '/api/sync-attempts', startRequest())
    const [parent] = await settled(running.url)
    expect(parent.state).toBe('partial')
    const receipt = parent.sources.find(source => source.state === 'partial').receipt
    const records = listRetainedRecords({ dbPath: f.appDbPath })
    const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
    await stop(running)
    const reopened = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('./fixtures/rejected-reopen.mjs', import.meta.url)), f.appDbPath],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))
    expect(reopened).toEqual({ attempts: [parent], records, evidence })
    catalog(f, [localSource(f, 'new-picker-choice')])
    const originalPackage = f.rtt.package
    f.rtt.package = { ...originalPackage, sha256: 'a'.repeat(64) }
    running = await startServer({ ...f, port: 0, sync })
    expect((await settled(running.url))).toEqual([parent])
    const command = retryBody(parent, 'captured-retry')
    expect((await post(running.url, '/api/sync-retries', command)).status).toBe(202)
    const [failed] = await settled(running.url)
    expect(failed.sources[0].receipt.reason).toBe('RTT_SCOPE_CHANGED')
    expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual(records)
    expect((await settled(running.url))[1]).toEqual(parent)
    f.rtt.package = originalPackage
    for (const [n, previous] of [[0, failed], [1, null]]) {
      const prior = previous ?? (await settled(running.url))[0]
      const body = retryBody(prior, `retry-again-${n}`)
      const started = await post(running.url, '/api/sync-retries', body)
      expect(started.status).toBe(202)
      const [child] = await settled(running.url)
      expect(child.state).toBe('partial')
      expect(child.parentAttemptId).toBe(prior.attemptId)
      expect(child.request).toMatchObject({ syncStart: '2026-10-01', syncEnd: '2026-10-27', window: parent.request.window,
        requestedSources: parent.request.requestedSources.filter(source => source.adapter === 'jira-rtt/v1'),
        retainedSuccesses: [{ attemptId: parent.attemptId }] })
      expect(child.sources[0].receipt).toMatchObject({ rejectedItems: 1, rejectedMembers: receipt.rejectedMembers,
        source: receipt.source, recordIds: receipt.recordIds, retryable: true })
      expect((await post(running.url, '/api/sync-retries', body)).body.attemptId).toBe(child.attemptId)
    }
    expect(localReads).toBe(1)
    expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual(records)
    expect(readCalendarEvidence({ dbPath: f.appDbPath })).toEqual(evidence)
  } finally { if (running.server.listening) await stop(running); rmSync(f.root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 5000)

it('rolls back mixed quarantine data and receipt together, then captured recovery Retry commits once', async () => {
  const f = mixed()
  const errors = []
  let running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt,
    onError: error => errors.push(error.message), fault: () => { throw Error('INJECTED_QUARANTINE_COMMIT') } } })
  try {
    await post(running.url, '/api/sync-attempts', startRequest())
    for (let n = 0; !errors.length && n < 100; n++) await new Promise(resolve => setTimeout(resolve, 10))
    expect(errors).toEqual(['INJECTED_QUARANTINE_COMMIT'])
    expect(listRetainedRecords({ dbPath: f.appDbPath })).toEqual([])
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toEqual([])
    const data = await (await fetch(`${running.url}/api/sync-attempts`)).json()
    expect(data.attempts[0].sources[0]).toMatchObject({ state: 'running', receipt: null })
    await stop(running)
    running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
    const [interrupted] = await settled(running.url)
    expect((await post(running.url, '/api/sync-retries', retryBody(interrupted, 'after-quarantine-rollback'))).status).toBe(202)
    const [child] = await settled(running.url)
    expect(child).toMatchObject({ state: 'partial', sources: [{ state: 'partial', receipt: {
      rejectedItems: 1, retainedItems: 1, reason: 'MEMBERS_QUARANTINED', retryable: true } }] })
    expect(listRetainedRecords({ dbPath: f.appDbPath })[0].sourceRevisions).toHaveLength(1)
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toHaveLength(1)
  } finally { if (running.server.listening) await stop(running); rmSync(f.root, { recursive: true, force: true }) }
})
