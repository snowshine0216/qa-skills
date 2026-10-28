import { afterEach, expect, it } from 'vitest'
import { admitApplicationRecords, clearRetainedCorrection, correctRetainedRecord,
  readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { createConflictFixture, recordSource } from './fixtures/record-conflict.mjs'

const fixtures = []
afterEach(() => fixtures.splice(0).forEach(fixture => fixture.dispose()))
const fixture = () => {
  const created = createConflictFixture('conflict-resolution')
  fixtures.push(created)
  return created
}
const source = recordSource

it('keeps raw-change review after an equal-clock common-failed baseline resolves', async () => {
  const f = fixture()
  const first = source(f, { id: 'failed-a', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T02:00:00Z', title: 'First title' })
  const second = source(f, { id: 'failed-b', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T02:00:00Z', title: 'Different title' })
  await admitApplicationRecords({ ...f, sources: [first, second] })
  correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 2,
    mutationId: 'owner-pass', value: 'ai-verify-pass', reason: 'Owner verified a passing retest.' })
  const newer = source(f, { id: 'newer-blocked', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T03:00:00Z', title: 'Resolved title' })
  await admitApplicationRecords({ ...f, sources: [newer] })

  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
    revision: 4, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass',
    selection: { state: 'latest' },
    conflict: { active: true, reason: 'raw-value-changed',
      baselineRawValue: 'ai-verify-failed', rawValue: 'ai-verify-blocked' },
    summary: { passed: 1, failed: 0, blocked: 0, timed: 1, excluded: 0 },
    sourceRevisions: [{}, {}, {}], history: [{}],
  })
})

it('requires source review when an unknown ambiguous baseline becomes resolved', async () => {
  const f = fixture()
  const failed = source(f, { id: 'tie-failed', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T02:00:00Z', title: 'Failed title' })
  const blocked = source(f, { id: 'tie-blocked', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T02:00:00Z', title: 'Blocked title' })
  await admitApplicationRecords({ ...f, sources: [failed, blocked] })
  correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 2,
    mutationId: 'owner-pass-unknown', value: 'ai-verify-pass',
    reason: 'Owner reviewed the ambiguous source evidence.' })
  const resolved = source(f, { id: 'resolved-blocked', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T03:00:00Z', title: 'Resolved title' })
  await admitApplicationRecords({ ...f, sources: [resolved] })

  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
    rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass', selection: { state: 'latest' },
    conflict: { active: true, reason: 'source-resolved', baselineRawValue: null,
      rawValue: 'ai-verify-blocked' }, summary: { passed: 1, excluded: 0 },
  })

  const reviewed = correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 4,
    mutationId: 'owner-re-review', value: 'ai-verify-pass', reason: 'Owner reviewed resolved evidence.' })
  expect(reviewed).toMatchObject({ revision: 5, conflict: { active: false, reason: null,
    baselineRawValue: 'ai-verify-blocked' }, history: [{}, {}] })
  const metadata = source(f, { id: 'metadata-only', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T04:00:00Z', title: 'Updated metadata title' })
  await admitApplicationRecords({ ...f, sources: [metadata] })
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
    revision: 6, conflict: { active: false, reason: null }, sourceRevisions: [{}, {}, {}, {}],
  })
  expect(clearRetainedCorrection({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 6,
    mutationId: 'owner-clear', reason: 'Restore the reviewed source value.' })).toMatchObject({
    revision: 7, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-blocked',
    conflict: { active: false, reason: null }, history: [{ action: 'correct' },
      { action: 'correct' }, { action: 'clear' }],
  })
})

it('distinguishes same-raw source resolution from a raw value matching the owner override', async () => {
  for (const [outcome, reason] of [
    ['ai-verify-failed', 'source-resolved'],
    ['ai-verify-pass', 'raw-value-changed'],
  ]) {
    const f = fixture()
    const first = source(f, { id: `tie-a-${reason}`, outcome: 'ai-verify-failed',
      observedAt: '2026-10-27T02:00:00Z', title: 'First title' })
    const second = source(f, { id: `tie-b-${reason}`, outcome: 'ai-verify-failed',
      observedAt: '2026-10-27T02:00:00Z', title: 'Different title' })
    await admitApplicationRecords({ ...f, sources: [first, second] })
    correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 2,
      mutationId: `owner-pass-${reason}`, value: 'ai-verify-pass', reason: 'Owner pass.' })
    const resolved = source(f, { id: `resolved-${reason}`, outcome,
      observedAt: '2026-10-27T03:00:00Z', title: 'Resolved title' })
    await admitApplicationRecords({ ...f, sources: [resolved] })
    expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
      rawValue: outcome, effectiveValue: 'ai-verify-pass',
      conflict: { active: true, reason, baselineRawValue: 'ai-verify-failed' },
    })
  }
})

it('flags an available raw value after a resolved unavailable baseline', async () => {
  const f = fixture()
  const unavailable = source(f, { id: 'resolved-unavailable', outcome: null,
    observedAt: '2026-10-27T02:00:00Z', title: 'Unavailable outcome' })
  await admitApplicationRecords({ ...f, sources: [unavailable] })
  correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 1,
    mutationId: 'owner-pass-unavailable', value: 'ai-verify-pass', reason: 'Owner pass.' })
  const available = source(f, { id: 'newer-failed', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T03:00:00Z', title: 'Available outcome' })
  await admitApplicationRecords({ ...f, sources: [available] })
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
    conflict: { active: true, reason: 'raw-value-changed', baselineRawValue: null,
      rawValue: 'ai-verify-failed' },
  })
})
