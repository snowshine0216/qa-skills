import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { readLedgerUsage } from '../../lib/backfill/ledgerRead.mjs'

const DDL = `CREATE TABLE rows (id TEXT NOT NULL, revision INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL,
  lane TEXT NOT NULL, date TEXT NOT NULL, written_at TEXT NOT NULL, PRIMARY KEY (id, revision))`

const body = (id, lane, facts, extra = {}) => ({ id, lane, date: '2026-11-20', facts, ...extra })

const seed = (path, revisions) => {
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(path)
  db.exec(DDL)
  const insert = db.prepare('INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?)')
  revisions.forEach(([revision, row]) => insert.run(row.id, revision, `d${revision}`, JSON.stringify(row), row.lane, row.date, '2026-11-20T00:00:00Z'))
  db.close()
}

const SU = 'session-usage:claude:s1'
const RC = 'run-cost:claude:s1:qa-test-run/K-1/runs/r1'

describe('readLedgerUsage (temp sqlite)', () => {
  let dir, path
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'backfill-ledger-'))
    path = join(dir, 'ledger.sqlite')
    seed(path, [
      [1, body(SU, 'session-usage', { costUsd: 1 })],
      [2, body(SU, 'session-usage', { costUsd: 2 })],
      [3, body(SU, 'session-usage', { costUsd: 2 }, { retired: true })],
      [1, body(RC, 'run-cost', { skill: 'qa-test-run' })],
      [1, body('defect:BCIN-1', 'defect', { resolution: 'Done' })],
    ])
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('returns the latest revision per id of the usage lanes, a retired revision included and marked', () => {
    const { rows } = readLedgerUsage({ path })
    expect(rows.map((r) => [r.id, r.revision, r.retired === true, r.facts])).toEqual([
      [RC, 1, false, { skill: 'qa-test-run' }],
      [SU, 3, true, { costUsd: 2 }],
    ])
  })

  it('carries each row revision written_at as writtenAt', () => {
    expect(readLedgerUsage({ path }).rows.map((r) => r.writtenAt)).toEqual(['2026-11-20T00:00:00Z', '2026-11-20T00:00:00Z'])
  })

  it('leaves the ledger file untouched (size and mtime)', () => {
    const before = statSync(path)
    readLedgerUsage({ path })
    const after = statSync(path)
    expect([after.size, after.mtimeMs]).toEqual([before.size, before.mtimeMs])
  })

  it('names a missing ledger file in a clear error', () => {
    expect(() => readLedgerUsage({ path: join(dir, 'missing.sqlite') })).toThrow(/^LEDGER_NOT_FOUND: .*missing\.sqlite$/)
  })
})
