import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, clearRetainedCorrection, correctRetainedRecord,
  readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-source-order-')))
  roots.push(root)
  return { root, dbPath: join(root, 'metrics.sqlite') }
}
function source(f, { id, outcome, observedAt, eventTime = '2026-10-27T01:00:00Z',
  issueId = '1', title = 'Verification', itemObservedAt = observedAt }) {
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: `retained/${id}`,
    observedAt, items: [{ id: 'jira:1', key: 'SYN-1', stream: 'rtt', kind: 'verification', title,
      outcome, observedAt: itemObservedAt, eventTime, sourceRef: `evidence/${id}.json`,
      metadata: issueId == null ? {} : { issueId } }] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(f.root, `${id}.json`), bytes)
  return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
}

it('selects the newest item observation across source IDs, array order, and intake batches', async () => {
  for (const order of ['together', 'newest-first', 'older-first']) {
    const f = fixture()
    const newest = source(f, { id: 'a-newest', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T04:00:00Z' })
    const older = source(f, { id: 'z-older', outcome: 'ai-verify-pass', observedAt: '2026-10-27T02:00:00Z' })
    if (order === 'together') await admitApplicationRecords({ ...f, sources: [older, newest] })
    else {
      const first = order === 'newest-first' ? newest : older
      await admitApplicationRecords({ ...f, sources: [first] })
      await admitApplicationRecords({ ...f, sources: [first, first === newest ? older : newest] })
    }
    expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
      rawValue: 'ai-verify-blocked', observedAt: '2026-10-27T04:00:00Z',
      evidence: { sourceId: 'a-newest' }, selection: { state: 'latest' },
      sourceRevisions: [{}, {}],
    })
  }
})

it('retains an older backfill without changing correction conflict or clear result', async () => {
  const f = fixture()
  const newest = source(f, { id: 'newest', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T04:00:00Z' })
  const older = source(f, { id: 'older', outcome: 'ai-verify-pass', observedAt: '2026-10-27T02:00:00Z' })
  await admitApplicationRecords({ ...f, sources: [newest] })
  correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 1,
    mutationId: 'override', value: 'ai-verify-failed', reason: 'Owner override.' })
  await admitApplicationRecords({ ...f, sources: [newest, older] })
  const retained = readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })
  expect(retained).toMatchObject({ revision: 3, rawValue: 'ai-verify-blocked',
    effectiveValue: 'ai-verify-failed', conflict: { active: false }, selection: { state: 'latest' } })
  expect(clearRetainedCorrection({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 3,
    mutationId: 'clear', reason: 'Use newest source.' })).toMatchObject({
    rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-blocked', summary: { blocked: 1 } })
})

it('qualifies equal-clock disagreement and unknown competing clocks without choosing a source', async () => {
  for (const kind of ['equal-conflict', 'unknown-competing']) {
    const f = fixture()
    const first = source(f, { id: `${kind}-a`, outcome: 'ai-verify-pass', observedAt: '2026-10-27T04:00:00Z' })
    const second = source(f, { id: `${kind}-b`, outcome: 'ai-verify-blocked',
      observedAt: '2026-10-27T04:00:00Z', itemObservedAt: kind === 'unknown-competing' ? null : '2026-10-27T04:00:00Z' })
    await admitApplicationRecords({ ...f, sources: [first, second] })
    expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
      rawValue: null, eventTime: '2026-10-27T01:00:00Z', evidence: null,
      selection: { state: 'ambiguous', candidates: [{}, {}] },
      eligibility: { state: 'excluded', code: 'SOURCE_ORDER_AMBIGUOUS' },
      summary: { passed: 0, failed: 0, blocked: 0, timed: 0, untimed: 0, excluded: 1 },
    })
  }
})

it('accepts equal instants with equivalent facts while retaining every source candidate', async () => {
  const f = fixture()
  const utc = source(f, { id: 'utc', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T04:00:00Z' })
  const shanghai = source(f, { id: 'shanghai', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T12:00:00+08:00' })
  await admitApplicationRecords({ ...f, sources: [shanghai, utc] })
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })).toMatchObject({
    rawValue: 'ai-verify-blocked', selection: { state: 'equivalent-latest', candidates: [{}, {}] },
    eligibility: { state: 'included' }, summary: { blocked: 1, timed: 1, excluded: 0 },
  })
})

it('retains A→B→A lineage and exact replay without changing concurrency or history', async () => {
  const f = fixture()
  const first = source(f, { id: 'a-first', outcome: 'ai-verify-pass', observedAt: '2026-10-27T01:00:00Z' })
  const second = source(f, { id: 'b-second', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T02:00:00Z' })
  const third = source(f, { id: 'a-third', outcome: 'ai-verify-pass', observedAt: '2026-10-27T03:00:00Z' })
  await admitApplicationRecords({ ...f, sources: [first, second, third] })
  const before = readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })
  await admitApplicationRecords({ ...f, sources: [third, first, second] })
  const replayed = readRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1' })
  expect(before).toMatchObject({ revision: 3, rawValue: 'ai-verify-pass', observedAt: '2026-10-27T03:00:00Z',
    evidence: { sourceId: 'a-third' }, sourceRevisions: [{}, {}, {}] })
  expect(replayed).toEqual(before)
})

it('keeps ambiguity and metric exclusion through correction revision and clear', async () => {
  const f = fixture()
  const pass = source(f, { id: 'tie-pass', outcome: 'ai-verify-pass', observedAt: '2026-10-27T04:00:00Z' })
  const blocked = source(f, { id: 'tie-blocked', outcome: 'ai-verify-blocked', observedAt: '2026-10-27T04:00:00Z' })
  await admitApplicationRecords({ ...f, sources: [pass, blocked] })
  const corrected = correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 2,
    mutationId: 'ambiguous-correction', value: 'ai-verify-failed', reason: 'Override ambiguous evidence.' })
  expect(corrected).toMatchObject({ rawValue: null, effectiveValue: 'ai-verify-failed',
    selection: { state: 'ambiguous' }, conflict: { active: false },
    summary: { failed: 0, timed: 0, untimed: 0, excluded: 1 } })
  const revised = correctRetainedRecord({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 3,
    mutationId: 'ambiguous-revision', value: 'ai-verify-blocked', reason: 'Revise owner outcome only.' })
  expect(revised).toMatchObject({ effectiveValue: 'ai-verify-blocked', selection: { state: 'ambiguous' },
    history: [{}, {}], summary: { blocked: 0, excluded: 1 } })
  expect(clearRetainedCorrection({ dbPath: f.dbPath, recordId: 'jira:1', expectedRevision: 4,
    mutationId: 'ambiguous-clear', reason: 'Clear while source order stays unresolved.' })).toMatchObject({
    rawValue: null, effectiveValue: null, selection: { state: 'ambiguous' },
    history: [{}, {}, {}], summary: { passed: 0, blocked: 0, excluded: 1 } })
})
