import { afterEach, expect, it } from 'vitest'
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadNodeSqlite } from '../../../../../../lib/nodeSqlite.mjs'
import { admitApplicationRecords, correctRetainedRecord, readCalendarEvidence,
  readRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { openRecordStore } from '../../../lib/dashboard/record-schema.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const item = (id, outcome, observedAt) => ({ id: `jira:${id}`, key: `SYN-${id}`,
  stream: 'rtt', kind: 'verification', outcome, observedAt,
  eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: id } })

function snapshot(root, id, filename, record) {
  const body = JSON.stringify({ schema: 'qa-progress-review-items/v1',
    sourceRef: `retained/${filename}`, observedAt: record.observedAt, items: [record] })
  writeFileSync(join(root, filename), body)
  return { id, type: 'item-snapshot', path: filename, sha256: sha256(body) }
}

async function legacyPairsFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-envelope-pairs-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const a = snapshot(root, 'legacy-a', 'a.json', item('A', 'ai-verify-failed', '2026-10-27T02:00:00Z'))
  const b = snapshot(root, 'legacy-b', 'b.json', item('B', 'ai-verify-blocked', '2026-10-27T03:00:00Z'))
  await admitApplicationRecords({ root, dbPath, sources: [a, b] })
  correctRetainedRecord({ dbPath, recordId: 'jira:A', expectedRevision: 1,
    mutationId: 'owner-a-pass', value: 'ai-verify-pass', reason: 'Preserve pair A correction.' })
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(dbPath)
  db.exec(`UPDATE retained_source_revisions SET source_id = 'legacy-shared';
    DROP TABLE retained_source_envelopes; PRAGMA user_version = 1`)
  db.close()
  return { root, dbPath, pairs: [{ ...a, id: 'legacy-shared' }, { ...b, id: 'legacy-shared' }] }
}

it('retains every legacy path/hash pair in either enrichment order without revision inflation', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const fixture = await legacyPairsFixture()
    const beforeA = readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:A' })
    const beforeB = readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:B' })
    for (const index of order) await admitApplicationRecords({ ...fixture,
      sources: [fixture.pairs[index]] })

    expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:A' })).toEqual(beforeA)
    expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:B' })).toEqual(beforeB)
    expect(readCalendarEvidence({ dbPath: fixture.dbPath }).sources).toMatchObject([
      { id: 'legacy-shared', path: 'a.json', sha256: fixture.pairs[0].sha256 },
      { id: 'legacy-shared', path: 'b.json', sha256: fixture.pairs[1].sha256 },
    ])
    const third = snapshot(fixture.root, 'legacy-shared', 'c.json',
      item('C', 'ai-verify-pass', '2026-10-27T04:00:00Z'))
    await expect(admitApplicationRecords({ ...fixture, sources: [third] }))
      .rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })
    expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:C' })).toBeNull()
  }
})

it('rejects path-only and hash-only changes against a legacy identity pair', async () => {
  const fixture = await legacyPairsFixture()
  const original = fixture.pairs[0]
  copyFileSync(join(fixture.root, original.path), join(fixture.root, 'same-bytes.json'))
  await expect(admitApplicationRecords({ ...fixture, sources: [
    { ...original, path: 'same-bytes.json' },
  ] })).rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })

  const changed = JSON.stringify({ schema: 'qa-progress-review-items/v1',
    sourceRef: 'retained/a.json', observedAt: '2026-10-27T05:00:00Z', items: [] })
  writeFileSync(join(fixture.root, original.path), changed)
  await expect(admitApplicationRecords({ ...fixture, sources: [
    { ...original, sha256: sha256(changed) },
  ] })).rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })
})

it('migrates schema-2 raw evidence unchanged and derives qualification on schema-3 HTTP reopen', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-envelope-schema2-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const db = openRecordStore(dbPath)
  db.exec(`DROP TABLE retained_source_envelopes;
    CREATE TABLE retained_source_envelopes(source_id TEXT PRIMARY KEY, source_path TEXT NOT NULL,
      source_sha256 TEXT NOT NULL, envelope_json TEXT NOT NULL, coverage_json TEXT NOT NULL);
    PRAGMA user_version = 2`)
  const envelopeJson = '{"id":"schema2-source","qualification":{"state":"complete-interval"}}'
  const coverageJson = JSON.stringify({ schema: 'qa-progress-calendar-coverage/v1', claims: [{
    stream: 'rtt', populationKey: 'rtt-authoritative-verification-events', read: 'complete',
    historicalCoverage: 'complete', window: { start: '2026-10-26T16:00:00.000Z',
      end: '2026-10-27T16:00:00.000Z', bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
    observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
    proofRefs: [{ path: 'proof.json', sha256: 'b'.repeat(64) }], gaps: '',
    qualification: { state: 'complete-interval' },
  }], diagnostics: [], qualification: { state: 'complete-interval' } })
  db.prepare('INSERT INTO retained_source_envelopes VALUES (?, ?, ?, ?, ?)')
    .run('schema2-source', 'source.json', 'a'.repeat(64), envelopeJson, coverageJson)
  db.close()

  openRecordStore(dbPath).close()
  const evidence = readCalendarEvidence({ dbPath })
  expect(evidence.sources).toMatchObject([{ id: 'schema2-source', path: 'source.json',
    sha256: 'a'.repeat(64) }])
  const { DatabaseSync } = loadNodeSqlite()
  const reopened = new DatabaseSync(dbPath)
  expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 })
  expect(reopened.prepare('PRAGMA table_info(retained_source_envelopes)').all()
    .filter(column => column.pk).map(column => column.name))
    .toEqual(['source_id', 'source_path', 'source_sha256'])
  expect(reopened.prepare(`SELECT envelope_json, coverage_json FROM retained_source_envelopes
    WHERE source_id = ?`).get('schema2-source')).toEqual({ envelope_json: envelopeJson,
    coverage_json: coverageJson })
  reopened.close()

  const first = await startServer({ root, appDbPath: dbPath, port: 0 })
  try {
    const response = await fetch(`${first.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
    expect(response.status).toBe(200)
    const calendar = await response.json()
    expect(calendar.days[0].rtt.status).toBe('partial')
    expect(calendar.sources[0].qualification.claims[0]).toEqual({ claimIndex: 0,
      state: 'qualified', reason: 'COVERAGE_GAPS_INVALID' })
  } finally {
    await new Promise(resolve => first.server.close(resolve))
  }

  const after = new DatabaseSync(dbPath)
  expect(after.prepare(`SELECT envelope_json, coverage_json FROM retained_source_envelopes
    WHERE source_id = ?`).get('schema2-source')).toEqual({ envelope_json: envelopeJson,
    coverage_json: coverageJson })
  after.close()
})

it('rolls back an earlier valid source when a later source conflicts in the same batch', async () => {
  const fixture = await legacyPairsFixture()
  const valid = snapshot(fixture.root, 'a-valid', 'valid.json',
    item('VALID', 'ai-verify-pass', '2026-10-27T04:00:00Z'))
  const conflict = snapshot(fixture.root, 'legacy-shared', 'conflict.json',
    item('CONFLICT', 'ai-verify-pass', '2026-10-27T04:00:00Z'))

  await expect(admitApplicationRecords({ ...fixture, sources: [valid, conflict] }))
    .rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:VALID' })).toBeNull()
  expect(readCalendarEvidence({ dbPath: fixture.dbPath }).sources).toEqual([])
})
