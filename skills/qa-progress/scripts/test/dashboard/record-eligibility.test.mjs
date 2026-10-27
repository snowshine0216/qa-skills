import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
async function retained({ issueId, eventTime }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-eligibility-')))
  roots.push(root)
  const item = { id: issueId ? `jira:${issueId}` : 'rtt:SYN-1', key: 'SYN-1', stream: 'rtt',
    kind: 'verification', outcome: 'ai-verify-pass', observedAt: '2026-10-27T04:00:00Z',
    eventTime, sourceRef: 'evidence/SYN-1.json', metadata: issueId ? { issueId } : {} }
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'fixture',
    observedAt: item.observedAt, items: [item] })
  writeFileSync(join(root, 'source.json'), bytes)
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath, sources: [
    { id: 'source', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] })
  return { dbPath, recordId: item.id }
}

it('excludes a timed verification without immutable identity before and after correction', async () => {
  const f = await retained({ issueId: null, eventTime: '2026-10-27T01:00:00Z' })
  const initial = readRetainedRecord(f)
  expect(initial).toMatchObject({ eventTime: '2026-10-27T01:00:00Z', identity: { state: 'qualified' },
    eligibility: { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING' },
    summary: { passed: 0, timed: 0, untimed: 0, excluded: 1 } })
  expect(correctRetainedRecord({ ...f, expectedRevision: 1, mutationId: 'correction',
    value: 'ai-verify-blocked', reason: 'Outcome correction only.' })).toMatchObject({
    identity: { state: 'qualified' }, eligibility: { code: 'IMMUTABLE_IDENTITY_MISSING' },
    summary: { passed: 0, blocked: 0, timed: 0, untimed: 0, excluded: 1 } })
})

it('distinguishes missing time from an eligible record with both authorities', async () => {
  const missingTime = readRetainedRecord(await retained({ issueId: '1', eventTime: null }))
  expect(missingTime).toMatchObject({ identity: { state: 'resolved' },
    eligibility: { state: 'excluded', code: 'VERIFICATION_TIME_MISSING' },
    summary: { passed: 0, timed: 0, untimed: 1, excluded: 1 } })
  const eligible = readRetainedRecord(await retained({ issueId: '2', eventTime: '2026-10-27T01:00:00Z' }))
  expect(eligible).toMatchObject({ identity: { state: 'resolved' }, eligibility: { state: 'included' },
    summary: { passed: 1, timed: 1, untimed: 0, excluded: 0 } })
})
