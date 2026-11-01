import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { fixture, capture } from './fixtures/candidates.mjs'
import { admitApplicationRecords, readRetainedRecord, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
it('candidate records are membership, not failed untimed RTT, and reject correction and clear at the server store boundary', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'first')
  await admitApplicationRecords({ root: f.root, sources: [descriptor], dbPath: f.appDbPath })
  const record = readRetainedRecord({ dbPath: f.appDbPath, recordId: 'rca-candidate:1' })
  expect(record.eligibility.code).toBe('RCA_MEMBERSHIP_ONLY')
  expect(record.summary).not.toHaveProperty('failed')
  const mutation = { dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision,
    mutationId: 'unsupported', reason: 'Cannot invent stage authority', value: 'ai-verify-pass' }
  expect(() => correctRetainedRecord(mutation)).toThrow('UNSUPPORTED_VALUE')
  expect(() => clearRetainedCorrection({ ...mutation, mutationId: 'clear' })).toThrow('UNSUPPORTED_VALUE')
  expect(readRetainedRecord({ dbPath: f.appDbPath, recordId: record.id })).toEqual(record)
})
it('rejects a cross-kind source trying to replace an RCA logical identity before selection', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'first')
  await admitApplicationRecords({ root: f.root, sources: [descriptor], dbPath: f.appDbPath })
  const { localSource } = await import('../sync/fixtures/local.mjs')
  const malicious = localSource(f, 'collision', [{ id: 'rca-candidate:1', key: 'SYN-1', kind: 'verification', stream: 'rtt', outcome: 'ai-verify-pass', eventTime: '2026-10-27T01:00:00Z' }])
  await expect(admitApplicationRecords({ root: f.root, sources: [malicious], dbPath: f.appDbPath })).rejects.toThrow('RCA_DOMAIN_CONFLICT')
  expect(readRetainedRecord({ dbPath: f.appDbPath, recordId: 'rca-candidate:1' }).stream).toBe('rca')
})
it('POST correction and unsupported Clear reject RCA without a durable mutation', async () => {
  const f = fixture(); roots.push(f.root)
  const { descriptor } = await capture(f.root, 'http')
  await admitApplicationRecords({ root: f.root, sources: [descriptor], dbPath: f.appDbPath })
  const { startServer } = await import('../../../lib/dashboard/server.mjs')
  const { post } = await import('../sync/fixtures/local.mjs')
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca: null } })
  try {
    const before = readRetainedRecord({ dbPath: f.appDbPath, recordId: 'rca-candidate:1' })
    for (const action of ['correct','clear']) {
      const response = await post(running.url, '/api/records/rca-candidate%3A1/corrections', { action,
        expectedRevision: before.revision, mutationId: `rca-${action}`, reason: 'No RCA field is correctable', value: 'ai-verify-pass' })
      expect(response).toEqual({ status: 400, body: { error: 'UNSUPPORTED_VALUE' } })
    }
    expect(readRetainedRecord({ dbPath: f.appDbPath, recordId: before.id })).toEqual(before)
  } finally { await new Promise(resolve => running.server.close(resolve)) }
})
