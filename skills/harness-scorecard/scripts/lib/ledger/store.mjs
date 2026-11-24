// I/O boundary: the append-only ledger in node:sqlite. There are no UPDATE or DELETE
// statements for rows, receipts or seen keys; a changed fact becomes a new revision.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { validateRow } from './schema.mjs'
import { contentDigest } from './latest.mjs'
import { isGrokRow } from './origin.mjs'

const SCHEMA_VERSION = 1

const DDL = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS rows (
    id TEXT NOT NULL, revision INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL,
    lane TEXT NOT NULL, date TEXT NOT NULL, written_at TEXT NOT NULL, PRIMARY KEY (id, revision));
  CREATE TABLE IF NOT EXISTS receipts (seq INTEGER PRIMARY KEY AUTOINCREMENT, source_id TEXT NOT NULL, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS seen_keys (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, presence TEXT NOT NULL, at TEXT NOT NULL, via TEXT NOT NULL);
`

const migrate = (db) => {
  db.exec(DDL)
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_version')
  if (!row) return db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('schema_version', String(SCHEMA_VERSION))
  if (Number(row.value) > SCHEMA_VERSION) throw new Error(`SCHEMA_TOO_NEW: store v${row.value}, code v${SCHEMA_VERSION}`)
  return null
}

const parseRow = (record) => ({ ...JSON.parse(record.body), revision: record.revision })

const appendOne = (statements, row, writtenAt) => {
  const latest = statements.latestOf.get(row.id)
  const digest = contentDigest(row)
  if (row.revision !== undefined && latest && row.revision <= latest.revision) throw new Error(`REVISION_EXISTS: ${row.id}@${row.revision}`)
  if (latest && latest.digest === digest) return 'unchanged'
  const revision = (latest?.revision ?? 0) + 1
  const { revision: _ignored, ...body } = row
  statements.insertRow.run(row.id, revision, digest, JSON.stringify(body), row.lane, row.date, writtenAt)
  return 'written'
}

const appendAll = (statements, rows, writtenAt) =>
  rows.reduce((acc, row) => {
    const check = validateRow(row)
    if (!check.ok) return { ...acc, rejected: [...acc.rejected, { id: row?.id ?? null, source: row?.source ?? null, errors: check.errors }] }
    const status = appendOne(statements, row, writtenAt)
    return { ...acc, [status]: acc[status] + 1 }
  }, { written: 0, unchanged: 0, rejected: [] })

// Rows of one source family that a complete read no longer emitted get a `retired` revision;
// latestRows hides them. A row that comes back gets a normal revision again. A family is a
// source.kind prefix, or { exact: kind } when a prefix would reach further (release 26.12 vs 26.12.1).
const inFamily = (kind, family) => (typeof family === 'string' ? kind.startsWith(family) : kind === family?.exact)

const retireMissing = (statements, emitted, prefixes, writtenAt) =>
  statements.latestAll.all().map(parseRow)
    .filter((r) => !r.retired && prefixes.some((p) => inFamily(r.source.kind, p)) && !emitted.has(r.id))
    .map(({ revision, ...r }) => appendOne(statements, { ...r, retired: true, source: { ...r.source, readAt: writtenAt } }, writtenAt))
    .filter((status) => status === 'written').length

// Rows, receipts and retirements are written in ONE transaction: all or nothing.
const appendRows = (db, statements) => (rows, writtenAt, { receipts = [], retireMissing: prefix = null } = {}) => {
  db.exec('BEGIN')
  try {
    const result = appendAll(statements, rows, writtenAt)
    const prefixes = [prefix].flat().filter(Boolean) // one family or several
    const retired = prefixes.length ? retireMissing(statements, new Set(rows.map((r) => r?.id)), prefixes, writtenAt) : 0
    receipts.forEach((receipt) => statements.insertReceipt.run(receipt.sourceId, JSON.stringify(receipt)))
    db.exec('COMMIT')
    return { ...result, retired }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const prepare = (db) => ({
  latestOf: db.prepare('SELECT revision, digest FROM rows WHERE id = ? ORDER BY revision DESC LIMIT 1'),
  insertRow: db.prepare('INSERT INTO rows (id, revision, digest, body, lane, date, written_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
  latestAll: db.prepare('SELECT r.revision, r.body FROM rows r JOIN (SELECT id, MAX(revision) AS m FROM rows GROUP BY id) l ON r.id = l.id AND r.revision = l.m ORDER BY r.id'),
  revisionsOf: db.prepare('SELECT revision, body FROM rows WHERE id = ? ORDER BY revision'),
  insertReceipt: db.prepare('INSERT INTO receipts (source_id, body) VALUES (?, ?)'),
  allReceipts: db.prepare('SELECT body FROM receipts ORDER BY seq'),
  insertSeen: db.prepare('INSERT INTO seen_keys (key, presence, at, via) VALUES (?, ?, ?, ?)'),
  seenSummary: db.prepare(`SELECT s.key, s.presence, s.at AS lastAt, s.via, f.firstSeenAt FROM seen_keys s
    JOIN (SELECT key, MAX(seq) AS m, MIN(at) AS firstSeenAt FROM seen_keys GROUP BY key) f ON s.key = f.key AND s.seq = f.m ORDER BY s.key`),
})

export const openStore = (path) => {
  mkdirSync(dirname(path), { recursive: true })
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(path)
  migrate(db)
  const statements = prepare(db)
  return Object.freeze({
    appendRows: appendRows(db, statements),
    // Retired rows and the retired Grok bots' rows are hidden; both stay stored (allRevisions).
    latestRows: () => statements.latestAll.all().map(parseRow).filter((r) => !r.retired && !isGrokRow(r)),
    allRevisions: (id) => statements.revisionsOf.all(id).map(parseRow),
    appendReceipt: (receipt) => { statements.insertReceipt.run(receipt.sourceId, JSON.stringify(receipt)) },
    receipts: () => statements.allReceipts.all().map((r) => JSON.parse(r.body)),
    appendSeenKey: ({ key, presence, at, via }) => { statements.insertSeen.run(key, presence, at, via) },
    seenKeys: () => statements.seenSummary.all().map((r) => ({ key: r.key, presence: r.presence, firstSeenAt: r.firstSeenAt, lastAt: r.lastAt, via: r.via })),
    close: () => db.close(),
  })
}
