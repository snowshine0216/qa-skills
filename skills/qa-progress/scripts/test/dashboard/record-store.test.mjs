import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, clearRetainedCorrection, correctRetainedRecord,
  readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

function admittedFixture({ outcome = 'ai-verify-failed', eventTime = '2026-10-27T01:00:00Z' } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-store-')))
  roots.push(root)
  const source = {
    schema: 'qa-progress-review-items/v1',
    sourceRef: 'audit/verification.json',
    observedAt: '2026-10-27T02:00:00Z',
    items: [{ id: 'jira:1001', key: 'SYN-1001', stream: 'rtt', kind: 'verification',
      title: 'Retained verification', outcome, eventTime, sourceRef: 'evidence/SYN-1001.json', metadata: { issueId: '1001' } }],
  }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'verification.json'), bytes)
  return { root, bytes, dbPath: join(root, 'metrics.sqlite'), sources: [
    { id: 'verification-20261027', type: 'item-snapshot', path: 'verification.json', sha256: sha256(bytes) },
  ] }
}

function changedSource(fixture, outcome) {
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'audit/verification-new.json',
    observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:1001', key: 'SYN-1001', stream: 'rtt',
      kind: 'verification', title: 'Retained verification', outcome, eventTime: '2026-10-27T01:00:00Z',
      sourceRef: 'evidence/SYN-1001-recheck.json', metadata: { issueId: '1001' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(fixture.root, 'verification-new.json'), bytes)
  return [{ id: 'verification-20261027-recheck', type: 'item-snapshot', path: 'verification-new.json', sha256: sha256(bytes) }]
}

it('reopens a hash-verified retained record with immutable evidence and a record-derived summary', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)

  const record = readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })

  expect(record).toMatchObject({
    id: 'jira:1001',
    revision: 1,
    rawValue: 'ai-verify-failed',
    effectiveValue: 'ai-verify-failed',
    evidence: { sourceId: 'verification-20261027', sourcePath: 'verification.json', sourceSha256: sha256(fixture.bytes) },
    summary: { passed: 0, failed: 1, blocked: 0, timed: 1, untimed: 0 },
  })
  expect(record.sourceRevisions).toHaveLength(1)
  expect(readFileSync(join(fixture.root, 'verification.json'), 'utf8')).toBe(fixture.bytes)
})

it('commits a reasoned correction before acknowledging it and reopens the effective summary', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)

  const saved = correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001',
    expectedRevision: 1, mutationId: 'correction-1001-pass', value: 'ai-verify-pass',
    reason: 'Owner verified the deployed fix.' })
  const reopened = readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })

  expect(saved).toMatchObject({ revision: 2, rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass',
    conflict: { active: false }, summary: { passed: 1, failed: 0, blocked: 0, timed: 1, untimed: 0 } })
  expect(saved.history).toEqual([expect.objectContaining({ action: 'correct', value: 'ai-verify-pass',
    reason: 'Owner verified the deployed fix.', mutationId: 'correction-1001-pass' })])
  expect(reopened).toEqual(saved)
})

it('replays a committed mutation identity without adding a correction revision', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)
  const mutation = { dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'lost-response-1001', value: 'ai-verify-pass', reason: 'Verified after deployment.' }

  const committed = correctRetainedRecord(mutation)
  const replayed = correctRetainedRecord(mutation)

  expect(replayed).toEqual(committed)
  expect(replayed.revision).toBe(2)
  expect(replayed.history).toHaveLength(1)
})

it('rejects a stale tab with the current durable record instead of overwriting it', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)
  correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'tab-a', value: 'ai-verify-pass', reason: 'Tab A verified the fix.' })

  let conflict
  try {
    correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
      mutationId: 'tab-b', value: 'ai-verify-blocked', reason: 'Tab B had stale evidence.' })
  } catch (error) { conflict = error }

  expect(conflict).toMatchObject({ code: 'STALE_REVISION', current: { revision: 2, effectiveValue: 'ai-verify-pass' } })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })).toMatchObject({
    revision: 2, effectiveValue: 'ai-verify-pass', history: [expect.objectContaining({ mutationId: 'tab-a' })],
  })
})

it('rolls back an injected transaction failure and accepts the unchanged mutation retry', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)
  const mutation = { dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'retry-after-rollback', value: 'ai-verify-pass', reason: 'Verified after deployment.' }

  expect(() => correctRetainedRecord({ ...mutation, fault: point => {
    if (point === 'before-commit') throw new Error('INJECTED_COMMIT_FAILURE')
  } })).toThrow('INJECTED_COMMIT_FAILURE')
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })).toMatchObject({
    revision: 1, effectiveValue: 'ai-verify-failed', history: [],
  })

  expect(correctRetainedRecord(mutation)).toMatchObject({ revision: 2, effectiveValue: 'ai-verify-pass' })
})

it('retains a correction across a changed source revision, flags conflict, and records an explicit clear', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)
  correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'owner-pass', value: 'ai-verify-pass', reason: 'Owner observed a passing retest.' })

  await admitApplicationRecords({ ...fixture, sources: changedSource(fixture, 'ai-verify-blocked') })
  const conflicted = readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })
  expect(conflicted).toMatchObject({ revision: 3, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass',
    conflict: { active: true, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass' } })
  expect(conflicted.sourceRevisions).toHaveLength(2)

  const cleared = clearRetainedCorrection({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 3,
    mutationId: 'owner-clear', reason: 'Use the latest blocked source result.' })
  expect(cleared).toMatchObject({ revision: 4, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-blocked',
    conflict: { active: false }, summary: { passed: 0, failed: 0, blocked: 1 } })
  expect(cleared.history.map(event => event.action)).toEqual(['correct', 'clear'])
})

it('detects source changes from the correction raw baseline, independent of the override value', async () => {
  const matchingOverride = admittedFixture()
  await admitApplicationRecords(matchingOverride)
  correctRetainedRecord({ dbPath: matchingOverride.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'baseline-pass', value: 'ai-verify-pass', reason: 'Owner pass override.' })
  await admitApplicationRecords({ ...matchingOverride,
    sources: changedSource(matchingOverride, 'ai-verify-pass') })
  expect(readRetainedRecord({ dbPath: matchingOverride.dbPath, recordId: 'jira:1001' })).toMatchObject({
    rawValue: 'ai-verify-pass', effectiveValue: 'ai-verify-pass',
    conflict: { active: true, baselineRawValue: 'ai-verify-failed', rawValue: 'ai-verify-pass' },
  })

  const metadataOnly = admittedFixture()
  await admitApplicationRecords(metadataOnly)
  correctRetainedRecord({ dbPath: metadataOnly.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'baseline-metadata', value: 'ai-verify-pass', reason: 'Owner pass override.' })
  await admitApplicationRecords({ ...metadataOnly, sources: changedSource(metadataOnly, 'ai-verify-failed') })
  expect(readRetainedRecord({ dbPath: metadataOnly.dbPath, recordId: 'jira:1001' })).toMatchObject({
    rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass',
    conflict: { active: false, baselineRawValue: 'ai-verify-failed', rawValue: 'ai-verify-failed' },
  })
})

it('keeps an untimed record visible while excluding it from timed verification totals', async () => {
  const fixture = admittedFixture({ eventTime: null })
  await admitApplicationRecords(fixture)

  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })).toMatchObject({
    eventTime: null,
    eligibility: { state: 'excluded', reason: 'No authoritative verification time is recorded.' },
    summary: { passed: 0, failed: 0, blocked: 0, timed: 0, untimed: 1 },
  })
})

it('rejects an unsupported correction value without changing retained state', async () => {
  const fixture = admittedFixture()
  await admitApplicationRecords(fixture)

  expect(() => correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'unsupported-outcome', value: 'success-ish', reason: 'Invalid client value.' }))
    .toThrow('UNSUPPORTED_VALUE')
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001' })).toMatchObject({
    revision: 1, effectiveValue: 'ai-verify-failed', history: [],
  })
})
