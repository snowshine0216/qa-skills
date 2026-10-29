import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, correctRetainedRecord, readCalendarEvidence,
  readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-legacy-')))
  roots.push(root)
  return { root, dbPath: join(root, 'metrics.sqlite') }
}

it('preserves a legacy RTT label and logical identity without inventing an outcome or event time', async () => {
  const f = fixture()
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained legacy audit',
    observedAt: '2026-10-27T02:00:00Z', items: [{ id: 'rtt:CGWS-9808', key: 'CGWS-9808',
      stream: 'rtt', kind: 'label-membership', eventTime: null, sourceRef: 'evidence/CGWS-9808.json',
      metadata: { label: 'ai-fix-confirmation', verificationAt: null,
        population: 'Transitional label membership; not a complete event-timed cohort.' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(f.root, 'legacy-rtt.json'), bytes)
  await admitApplicationRecords({ ...f, sources: [
    { id: 'legacy-rtt', type: 'item-snapshot', path: 'legacy-rtt.json', sha256: sha256(bytes) },
  ] })

  const record = readRetainedRecord({ dbPath: f.dbPath, recordId: 'rtt:CGWS-9808' })
  expect(record).toMatchObject({ rawValue: 'ai-fix-confirmation', effectiveValue: 'ai-fix-confirmation',
    eventTime: null, identity: { state: 'qualified', recordId: 'rtt:CGWS-9808',
      reason: 'Immutable provider ID is not recorded; retained logical identity preserved.' },
    eligibility: { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING',
      reason: 'Immutable provider ID is not recorded; retained logical identity preserved.' },
    summary: { passed: 0, failed: 0, blocked: 0, timed: 0, untimed: 1 } })
  expect(correctRetainedRecord({ dbPath: f.dbPath, recordId: 'rtt:CGWS-9808', expectedRevision: 1,
    mutationId: 'legacy-owner-correction', value: 'ai-verify-pass', reason: 'Owner added a correction.' }))
    .toMatchObject({ effectiveValue: 'ai-verify-pass', summary: { passed: 0, timed: 0, untimed: 1 } })
})

it('upgrades an earlier application schema in place without losing its retained record', () => {
  const f = fixture()
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(f.dbPath)
  const item = { id: 'jira:1001', key: 'SYN-1001', stream: 'rtt', kind: 'verification',
    outcome: 'ai-verify-failed', eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: '1001' } }
  db.exec(`CREATE TABLE retained_records(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, stream TEXT NOT NULL,
    kind TEXT NOT NULL, record_key TEXT NOT NULL, current_source_revision INTEGER NOT NULL);
    CREATE TABLE retained_source_revisions(record_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
    source_id TEXT NOT NULL, source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL, item_sha256 TEXT NOT NULL,
    observed_at TEXT, item_json TEXT NOT NULL, PRIMARY KEY(record_id, source_revision),
    UNIQUE(record_id, source_id, item_sha256)); PRAGMA user_version = 0;`)
  db.prepare('INSERT INTO retained_records VALUES (?, 1, ?, ?, ?, 1)').run(item.id, item.stream, item.kind, item.key)
  db.prepare('INSERT INTO retained_source_revisions VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
    .run(item.id, 'earlier-source', 'earlier.json', 'a'.repeat(64), sha256(JSON.stringify(item)),
      '2026-10-27T02:00:00Z', JSON.stringify(item))
  db.close()

  const saved = correctRetainedRecord({ dbPath: f.dbPath, recordId: item.id, expectedRevision: 1,
    mutationId: 'upgrade-correction', value: 'ai-verify-pass', reason: 'Correction after schema upgrade.' })
  expect(saved).toMatchObject({ id: item.id, revision: 2, rawValue: 'ai-verify-failed',
    effectiveValue: 'ai-verify-pass', history: [expect.objectContaining({ mutationId: 'upgrade-correction' })] })
})

it('reopens a populated version-1 store without trusting a stale pointer or stored clock fallback', () => {
  const f = fixture()
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(f.dbPath)
  db.exec(`CREATE TABLE retained_records(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, stream TEXT NOT NULL,
    kind TEXT NOT NULL, record_key TEXT NOT NULL, current_source_revision INTEGER NOT NULL, correction_json TEXT);
    CREATE TABLE retained_source_revisions(record_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
    source_id TEXT NOT NULL, source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL, item_sha256 TEXT NOT NULL,
    observed_at TEXT, item_json TEXT NOT NULL, PRIMARY KEY(record_id, source_revision),
    UNIQUE(record_id, source_id, item_sha256));
    CREATE TABLE retained_correction_history(record_id TEXT NOT NULL, event_revision INTEGER NOT NULL,
    mutation_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, action TEXT NOT NULL, value_json TEXT,
    reason TEXT NOT NULL, committed_at TEXT NOT NULL, result_json TEXT, PRIMARY KEY(record_id, event_revision));
    PRAGMA user_version = 1;`)
  const newest = { id: 'jira:1', key: 'SYN-1', stream: 'rtt', kind: 'verification', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T04:00:00Z', eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: '1' } }
  const older = { ...newest, outcome: 'ai-verify-pass', observedAt: '2026-10-27T02:00:00Z' }
  db.prepare('INSERT INTO retained_records VALUES (?, 2, ?, ?, ?, 2, ?)')
    .run(newest.id, newest.stream, newest.kind, newest.key,
      canonicalJson({ field: 'outcome', value: 'ai-verify-failed', sourceRevision: 1 }))
  const insert = db.prepare('INSERT INTO retained_source_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  insert.run(newest.id, 1, 'newest', 'newest.json', 'a'.repeat(64), sha256(canonicalJson(newest)), newest.observedAt, canonicalJson(newest))
  insert.run(newest.id, 2, 'older', 'older.json', 'b'.repeat(64), sha256(canonicalJson(older)), older.observedAt, canonicalJson(older))
  const request = { action: 'correct', id: newest.id, expectedRevision: 1, mutation: 'old-replay',
    value: 'ai-verify-failed', reason: 'Earlier acknowledged correction.' }
  db.prepare('INSERT INTO retained_correction_history VALUES (?, 2, ?, ?, ?, ?, ?, ?, ?)')
    .run(newest.id, request.mutation, sha256(canonicalJson(request)), request.action,
      canonicalJson(request.value), request.reason, '2026-10-27T05:00:00Z', canonicalJson({ receipt: 'preserved' }))
  db.close()

  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: newest.id })).toMatchObject({
    rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-failed', selection: { state: 'latest' },
    evidence: { sourceId: 'newest' } })
  expect(correctRetainedRecord({ dbPath: f.dbPath, recordId: newest.id, expectedRevision: 1,
    mutationId: request.mutation, value: request.value, reason: request.reason })).toEqual({ receipt: 'preserved' })
})

it('ignores an unsafe stored observed_at fallback for an explicit-null competing item clock', () => {
  const f = fixture()
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(f.dbPath)
  db.exec(`CREATE TABLE retained_records(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, stream TEXT NOT NULL,
    kind TEXT NOT NULL, record_key TEXT NOT NULL, current_source_revision INTEGER NOT NULL, correction_json TEXT);
    CREATE TABLE retained_source_revisions(record_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
    source_id TEXT NOT NULL, source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL, item_sha256 TEXT NOT NULL,
    observed_at TEXT, item_json TEXT NOT NULL, PRIMARY KEY(record_id, source_revision),
    UNIQUE(record_id, source_id, item_sha256));
    CREATE TABLE retained_correction_history(record_id TEXT NOT NULL, event_revision INTEGER NOT NULL,
    mutation_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, action TEXT NOT NULL, value_json TEXT,
    reason TEXT NOT NULL, committed_at TEXT NOT NULL, result_json TEXT, PRIMARY KEY(record_id, event_revision));
    PRAGMA user_version = 1;`)
  const known = { id: 'jira:2', key: 'SYN-2', stream: 'rtt', kind: 'verification', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T04:00:00Z', eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: '2' } }
  const unknown = { ...known, outcome: 'ai-verify-pass', observedAt: null }
  db.prepare('INSERT INTO retained_records VALUES (?, 2, ?, ?, ?, 2, NULL)')
    .run(known.id, known.stream, known.kind, known.key)
  const insert = db.prepare('INSERT INTO retained_source_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  insert.run(known.id, 1, 'known', 'known.json', 'a'.repeat(64), sha256(canonicalJson(known)), known.observedAt, canonicalJson(known))
  insert.run(known.id, 2, 'unknown', 'unknown.json', 'b'.repeat(64), sha256(canonicalJson(unknown)), '2099-01-01T00:00:00Z', canonicalJson(unknown))
  db.close()
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: known.id })).toMatchObject({
    rawValue: null, selection: { state: 'ambiguous' }, eligibility: { code: 'SOURCE_ORDER_AMBIGUOUS' } })
})

it('rejects the first changed source pair after schema-1 upgrade and permits exact enrichment', async () => {
  const f = fixture()
  const originalItem = { id: 'jira:legacy-pair', key: 'SYN-PAIR', stream: 'rtt', kind: 'verification',
    outcome: 'ai-verify-failed', observedAt: '2026-10-27T02:00:00Z',
    eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: 'legacy-pair' } }
  const originalBody = JSON.stringify({ schema: 'qa-progress-review-items/v1',
    sourceRef: 'retained/original.json', observedAt: originalItem.observedAt, items: [originalItem] })
  writeFileSync(join(f.root, 'original.json'), originalBody)
  const original = { id: 'legacy-source', type: 'item-snapshot', path: 'original.json',
    sha256: sha256(originalBody) }
  await admitApplicationRecords({ ...f, sources: [original] })
  const corrected = correctRetainedRecord({ dbPath: f.dbPath, recordId: originalItem.id,
    expectedRevision: 1, mutationId: 'legacy-pair-owner-pass', value: 'ai-verify-pass',
    reason: 'Owner retained this correction.' })
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(f.dbPath)
  db.exec('DROP TABLE retained_source_envelopes; PRAGMA user_version = 1')
  db.close()

  const changedBody = JSON.stringify({ schema: 'qa-progress-review-items/v1',
    sourceRef: 'retained/changed.json', observedAt: '2026-10-27T03:00:00Z',
    items: [{ ...originalItem, outcome: 'ai-verify-blocked', observedAt: '2026-10-27T03:00:00Z' }] })
  writeFileSync(join(f.root, 'changed.json'), changedBody)
  const changed = { id: original.id, type: 'item-snapshot', path: 'changed.json',
    sha256: sha256(changedBody) }

  await expect(admitApplicationRecords({ ...f, sources: [changed] }))
    .rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: originalItem.id })).toEqual(corrected)
  expect(readCalendarEvidence({ dbPath: f.dbPath }).sources).toEqual([])

  await expect(admitApplicationRecords({ ...f, sources: [original] })).resolves
    .toEqual({ accepted: 1, rejected: [] })
  expect(readRetainedRecord({ dbPath: f.dbPath, recordId: originalItem.id })).toEqual(corrected)
  expect(readCalendarEvidence({ dbPath: f.dbPath }).sources).toMatchObject([
    { id: original.id, path: original.path, sha256: original.sha256 },
  ])
})
