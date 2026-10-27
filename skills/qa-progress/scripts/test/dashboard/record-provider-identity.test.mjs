import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

function fixture(name, metadata, { observedAt = '2026-10-27T04:00:00Z',
  recordId = `rtt:${name}` } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-provider-identity-')))
  roots.push(root)
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: `${name}.json`,
    observedAt: '2026-10-27T04:00:00Z', items: [{ id: recordId, key: name, stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-pass', observedAt,
      eventTime: '2026-10-27T01:00:00Z', sourceRef: `evidence/${name}.json`, metadata }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  return { root, dbPath: join(root, 'metrics.sqlite'), recordId, sources: [
    { id: name, type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] }
}

it.each([
  ['empty', { issueId: '' }],
  ['whitespace', { issueId: '   ' }],
  ['null', { issueId: null }],
  ['missing', {}],
])('keeps admitted %s provider identity qualified before and after correction', async (name, metadata) => {
  const input = fixture(name, metadata)
  expect(await admitApplicationRecords(input)).toEqual({ accepted: 1, rejected: [] })
  const expected = { identity: { state: 'qualified', providerId: null },
    eligibility: { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING' },
    summary: { passed: 0, timed: 0, excluded: 1 } }
  expect(readRetainedRecord(input)).toMatchObject(expected)
  expect(correctRetainedRecord({ dbPath: input.dbPath, recordId: input.recordId,
    expectedRevision: 1, mutationId: `correct-${name}`, value: 'ai-verify-blocked',
    reason: 'Correct outcome without creating identity.' })).toMatchObject(expected)
})

it.each([
  ['boolean', { issueId: false }],
  ['array', { issueId: ['123'] }],
  ['object', { issueId: { value: '123' } }],
])('rejects a hash-verified source with %s provider identity', async (name, metadata) => {
  const input = fixture(name, metadata)
  expect(await admitApplicationRecords(input)).toEqual({ accepted: 0,
    rejected: [{ id: name, code: 'INVALID_PROJECTION_SHAPE' }] })
  expect(readRetainedRecord(input)).toBeNull()
})

it.each([
  ['opaque', { issueId: 'ACME-42/prod' }, 'ACME-42/prod'],
  ['numeric', { issueId: 42001 }, '42001'],
])('preserves an admitted %s provider identity as authoritative', async (name, metadata, providerId) => {
  const input = fixture(name, metadata)
  expect(await admitApplicationRecords(input)).toEqual({ accepted: 1, rejected: [] })
  expect(readRetainedRecord(input)).toMatchObject({ identity: { state: 'resolved', providerId },
    eligibility: { state: 'included', code: 'ELIGIBLE' },
    summary: { passed: 1, timed: 1, excluded: 0 } })
})

async function sharedProjection(kind, issueId) {
  const input = fixture(`${kind}-a`, { issueId })
  const second = fixture(`${kind}-b`, { issueId }, {
    observedAt: kind === 'unknown-clock' ? null : '2026-10-27T04:00:00Z',
    recordId: input.recordId,
  })
  const secondBytes = readFileSync(join(second.root, 'source.json'), 'utf8')
  writeFileSync(join(input.root, 'second.json'), secondBytes)
  const sources = [input.sources[0], { ...second.sources[0], path: 'second.json', sha256: sha256(secondBytes) }]
  await admitApplicationRecords({ ...input, sources })
  return readRetainedRecord(input)
}

it.each([
  ['equal-clock', ''],
  ['unknown-clock', '   '],
])('does not promote invalid identity in an %s shared-source projection', async (kind, issueId) => {
  expect(await sharedProjection(kind, issueId)).toMatchObject({
    selection: { state: 'ambiguous' }, identity: { state: 'qualified', providerId: null },
    eligibility: { state: 'excluded', code: 'SOURCE_ORDER_AMBIGUOUS' },
    summary: { passed: 0, timed: 0, excluded: 1 },
  })
})
