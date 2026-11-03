import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { admitApplicationRecords, correctRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const roots = []
const servers = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

async function schemaOneFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-server-schema1-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const snapshot = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/original.json',
    observedAt: '2026-10-27T02:00:00Z', items: [{ id: 'jira:1001', key: 'SYN-1001',
      stream: 'rtt', kind: 'verification', outcome: 'ai-verify-failed',
      eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: '1001' } }] }
  const bytes = JSON.stringify(snapshot)
  writeFileSync(join(root, 'original.json'), bytes)
  await admitApplicationRecords({ root, dbPath, sources: [{ id: 'retained-v1-id',
    type: 'item-snapshot', path: 'original.json', sha256: sha256(bytes) }] })
  correctRetainedRecord({ dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'owner-pass', value: 'ai-verify-pass', reason: 'Owner verified.' })
  const db = new DatabaseSync(dbPath)
  db.exec('DROP TABLE retained_source_envelopes; PRAGMA user_version = 1')
  db.close()
  return { root, dbPath }
}

it('upgrades a supplied schema-1 application database before listening', async () => {
  const fixture = await schemaOneFixture()
  const started = await startServer({ root: fixture.root, appDbPath: fixture.dbPath,
    dbPath: join(fixture.root, 'review.sqlite'), port: 0 })
  servers.push(started.server)

  const records = await fetch(`${started.url}/api/records`)
  const calendar = await fetch(`${started.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(records.status).toBe(200)
  expect(await records.json()).toMatchObject({ records: [{ id: 'jira:1001', revision: 2,
    rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass',
    history: [expect.objectContaining({ mutationId: 'owner-pass' })] }] })
  expect(calendar.status).toBe(200)
  expect(await calendar.json()).toMatchObject({ days: [{ rtt: {
    status: 'unknown', coverage: { status: 'unknown' },
  } }] })
  const db = new DatabaseSync(fixture.dbPath)
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 })
  db.close()

  await new Promise(resolve => started.server.close(resolve))
  expect(correctRetainedRecord({ dbPath: fixture.dbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'owner-pass', value: 'ai-verify-pass', reason: 'Owner verified.' }))
    .toMatchObject({ id: 'jira:1001', revision: 2, effectiveValue: 'ai-verify-pass' })
  const reopened = await startServer({ root: fixture.root, appDbPath: fixture.dbPath,
    dbPath: join(fixture.root, 'review.sqlite'), port: 0 })
  servers.push(reopened.server)
  expect(await (await fetch(`${reopened.url}/api/records`)).json()).toMatchObject({
    records: [{ id: 'jira:1001', revision: 2, effectiveValue: 'ai-verify-pass' }],
  })
})

it('rejects a future application schema before listening or changing journal and data', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-server-future-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const future = new DatabaseSync(dbPath)
  future.exec(`PRAGMA user_version = 77;
    CREATE TABLE future_marker(value TEXT);
    INSERT INTO future_marker VALUES ('retained')`)
  const journal = future.prepare('PRAGMA journal_mode').get().journal_mode
  future.close()

  await expect(startServer({ root, appDbPath: dbPath, dbPath: join(root, 'review.sqlite'), port: 0 }))
    .rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION', version: 77 })
  const unchanged = new DatabaseSync(dbPath)
  expect(unchanged.prepare('PRAGMA user_version').get()).toEqual({ user_version: 77 })
  expect(unchanged.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: journal })
  expect(unchanged.prepare('SELECT value FROM future_marker').get()).toEqual({ value: 'retained' })
  unchanged.close()
})
