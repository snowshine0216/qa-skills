import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0)) await dispose()
})

async function pairFixture(spacedId = 'jira:1 ', { includeNeighbor = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-opaque-identity-')))
  const dbPath = join(root, 'metrics.sqlite')
  const item = (id, key, issueId) => ({ id, key, stream: 'rtt', kind: 'verification',
    outcome: 'ai-verify-failed', observedAt: '2026-10-27T04:00:00Z',
    eventTime: '2026-10-27T01:00:00Z', sourceRef: `evidence/${key}.json`, metadata: { issueId } })
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'pair.json',
    observedAt: '2026-10-27T04:00:00Z', items: [
      ...(includeNeighbor ? [item('jira:1', 'SYN-1', '1')] : []), item(spacedId, 'SYN-2', '2'),
    ] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  await admitApplicationRecords({ root, dbPath, sources: [
    { id: 'pair', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] })
  cleanup.push(async () => rmSync(root, { recursive: true, force: true }))
  return { root, dbPath, appDbPath: dbPath, spacedId }
}

function correction(fixture, overrides = {}) {
  return { dbPath: fixture.dbPath, recordId: fixture.spacedId, expectedRevision: 1,
    mutationId: 'opaque-mutation', value: 'ai-verify-pass', reason: 'Correct the selected record only.',
    ...overrides }
}

it('preserves exact record and mutation IDs for replay and conflict checks', async () => {
  const fixture = await pairFixture()
  const mutation = correction(fixture)
  const committed = correctRetainedRecord(mutation)
  expect(correctRetainedRecord(mutation)).toEqual(committed)
  expect(committed).toMatchObject({ id: 'jira:1 ', key: 'SYN-2', revision: 2,
    history: [expect.objectContaining({ mutationId: 'opaque-mutation' })] })

  const neighbor = correctRetainedRecord(correction(fixture, { recordId: 'jira:1',
    mutationId: 'opaque-mutation ', reason: 'Correct the neighboring record independently.' }))
  expect(neighbor).toMatchObject({ id: 'jira:1', key: 'SYN-1', revision: 2,
    history: [expect.objectContaining({ mutationId: 'opaque-mutation ' })] })
  expect(() => correctRetainedRecord(correction(fixture, { recordId: 'jira:1',
    mutationId: 'opaque-mutation ', value: 'ai-verify-blocked',
    reason: 'A changed payload cannot reuse the exact mutation identity.' }))).toThrowError(
    expect.objectContaining({ code: 'MUTATION_ID_CONFLICT' }))
})

it('updates an exact spaced record when no trimmed peer exists', async () => {
  const fixture = await pairFixture('jira:9 ', { includeNeighbor: false })
  expect(correctRetainedRecord(correction(fixture))).toMatchObject({
    id: 'jira:9 ', key: 'SYN-2', revision: 2, effectiveValue: 'ai-verify-pass',
  })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:9' })).toBeNull()
})

it.each(['jira:1 ', ' jira:1'])('updates only the exact HTTP-selected record %j', async spacedId => {
  const fixture = await pairFixture(spacedId)
  const running = await startServer({ root: fixture.root, appDbPath: fixture.dbPath, port: 0 })
  cleanup.push(async () => new Promise(resolve => running.server.close(resolve)))
  const selected = await fetch(`${running.url}/api/records/${encodeURIComponent(spacedId)}`)
  expect(await selected.json()).toMatchObject({ id: spacedId, key: 'SYN-2', revision: 1 })

  const response = await fetch(`${running.url}/api/records/${encodeURIComponent(spacedId)}/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'correct', expectedRevision: 1, mutationId: `http-${spacedId}`,
      value: 'ai-verify-pass', reason: 'Correct the exact selected record.' }),
  })
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ id: spacedId, key: 'SYN-2', revision: 2,
    effectiveValue: 'ai-verify-pass' })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1' })).toMatchObject({
    key: 'SYN-1', revision: 1, effectiveValue: 'ai-verify-failed', history: [],
  })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: spacedId })).toMatchObject({
    key: 'SYN-2', revision: 2, effectiveValue: 'ai-verify-pass', history: [{}],
  })

  const cleared = await fetch(`${running.url}/api/records/${encodeURIComponent(spacedId)}/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'clear', expectedRevision: 2, mutationId: `clear-${spacedId}`,
      reason: 'Clear the exact selected record.' }),
  })
  expect(cleared.status).toBe(200)
  expect(await cleared.json()).toMatchObject({ id: spacedId, key: 'SYN-2', revision: 3,
    effectiveValue: 'ai-verify-failed' })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1' })).toMatchObject({
    key: 'SYN-1', revision: 1, effectiveValue: 'ai-verify-failed', history: [],
  })
})
