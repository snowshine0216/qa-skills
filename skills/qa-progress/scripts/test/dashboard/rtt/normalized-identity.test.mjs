import { it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { site } from './fixtures/provider.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'

const recordId = issueId => `rtt:${site}:${issueId}:comment:e2`
const withIdentity = (data, issueId, key = 'OLD-1') => ({ ...data,
  observations: data.observations.map(observation => ({ ...observation,
    issue: { ...observation.issue, id: issueId, key, self: `https://${site}/rest/api/3/issue/${issueId}` } })) })

async function identityFixture(issueId) {
  const f = await refinedFixture({ admitInitial: false })
  const original = f.original('identity-original', data => withIdentity(data, issueId))
  await f.admit([original])
  return { ...f, source: original, id: recordId(issueId),
    revision: value => f.normalized({ inputs: [original],
      item: { id: recordId(issueId), metadata: { provider: site, issueId: value } } }) }
}

function expectUnbound(f) {
  const view = f.query(), record = f.record(f.id)
  expect(record).toMatchObject({ rawValue: 'ai-verify-blocked', eventTime: null,
    eligibility: { state: 'excluded' } })
  expect(record.eligibility.reason).toContain('qualified')
  expect(view.span.rtt.components.blocked).toBe(0)
  expect(view.rtt.selectedIssues.some(event => event.recordId === f.id)).toBe(false)
  expect(view.rtt.details).toContainEqual(expect.objectContaining({ recordId: f.id,
    eventTime: null, gaps: expect.arrayContaining([expect.objectContaining({
      code: 'normalized-event-proof-unbound', action: expect.stringContaining('identity') })]) }))
}

it('retains exact unsafe JSON identity as qualified evidence without borrowing the original clock', async () => {
  const f = await identityFixture('9007199254740992')
  try {
    const originalBytes = readFileSync(join(f.root, f.source.path), 'utf8')
    const revision = f.revision('WIRE_UNSAFE_ID'), path = join(f.root, revision.path)
    const bytes = readFileSync(path, 'utf8').replace('"issueId":"WIRE_UNSAFE_ID"', '"issueId":9007199254740993')
    expect(bytes).toContain('"issueId":9007199254740993')
    writeFileSync(path, bytes)
    expect(await f.admit([{ ...revision, sha256: sha256(bytes) }])).toMatchObject({ accepted: 1 })
    expectUnbound(f)
    expect(f.record(f.id).sourceRevisions).toContainEqual(expect.objectContaining({
      item: expect.objectContaining({ metadata: { provider: site, issueId: 9007199254740992 } }) }))
    expect(readFileSync(path, 'utf8')).toBe(bytes)
    expect(readFileSync(join(f.root, f.source.path), 'utf8')).toBe(originalBytes)
    const independent = f.original('independent99', data => withIdentity(data, '99', 'INDEPENDENT-99'))
    await f.admit([independent])
    expect(f.query().span.rtt.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
    const current = f.record(f.id)
    correctRetainedRecord({ dbPath: f.appDbPath, recordId: f.id, expectedRevision: current.revision,
      mutationId: 'cannot-repair-identity', value: 'ai-verify-pass', reason: 'Outcome cannot prove immutable identity' })
    expect(f.record(f.id).effectiveValue).toBe('ai-verify-pass')
    expectUnbound(f)
    expect(f.query().span.rtt.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
  } finally { f.close() }
})

it.each([
  ['arbitrary-length exact string', '1234567890123456789012345678901234567890', '1234567890123456789012345678901234567890'],
  ['matching large string', '9007199254740992', '9007199254740992'],
  ['maximum safe integer', '9007199254740991', Number.MAX_SAFE_INTEGER],
  ['ordinary safe integer', '42', 42],
  ['ordinary string', '42', '42']
])('binds lossless %s identity to the exact original', async (_, issueId, value) => {
  const f = await identityFixture(issueId)
  try {
    expect(await f.admit([f.revision(value)])).toMatchObject({ accepted: 1 })
    expect(f.query().span.rtt.components).toEqual({ passed: 0, failed: 0, blocked: 1 })
    expect(f.record(f.id)).toMatchObject({ eventTime: '2026-10-27T02:00:00.000Z',
      eligibility: { state: 'included' } })
    expect(f.query().rtt.selectedIssues[0].identity.issueId).toBe(issueId)
  } finally { f.close() }
})

it.each([
  ['unsafe numeric', '9007199254740992', 9007199254740992],
  ['neighboring long string', '9007199254740992', '9007199254740993'],
  ['different safe integer', '9007199254740992', Number.MAX_SAFE_INTEGER],
  ['missing', '42', undefined], ['null', '42', null], ['empty string', '42', ''],
  ['zero string', '42', '0'], ['zero number', '42', 0], ['negative', '42', -42],
  ['fraction', '42', 42.5], ['leading zero', '42', '042']
])('retains %s identity without timed contribution or coercion', async (_, issueId, value) => {
  const f = await identityFixture(issueId)
  try {
    const revision = f.revision(value), raw = readFileSync(join(f.root, revision.path), 'utf8')
    expect(await f.admit([revision])).toMatchObject({ accepted: 1 })
    expectUnbound(f)
    const record = f.record(f.id)
    await f.admit([revision])
    expect(f.record(f.id)).toEqual(record)
    expect(readFileSync(join(f.root, revision.path), 'utf8')).toBe(raw)
  } finally { f.close() }
})


it.each([['single-element array', ['42']], ['object', {}], ['boolean', true]])(
  'preserves producer rejection of %s identity before binding', async (_, value) => {
    const f = await identityFixture('42')
    try {
      const revision = f.revision(value), path = join(f.root, revision.path), raw = readFileSync(path, 'utf8')
      expect(await f.admit([revision])).toMatchObject({ accepted: 0,
        rejected: [expect.objectContaining({ code: 'INVALID_PROJECTION_SHAPE' })] })
      expect(f.query().span.rtt.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
      expect(f.record(f.id).sourceRevisions).toHaveLength(1)
      expect(readFileSync(path, 'utf8')).toBe(raw)
    } finally { f.close() }
  })
