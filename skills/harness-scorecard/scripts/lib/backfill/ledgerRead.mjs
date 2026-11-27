// I/O edge of the task-metrics backfill (design-backfill.md T34): the usage rows of the scorecard ledger,
// read-only. Never openStore (it migrates and writes): a read-only DatabaseSync, one SELECT, closed after.
// Latest revision per id for the session-usage and run-cost lanes, retired revisions included (their body
// carries retired: true), so the backfill still works after the usage source has stopped. Each row carries its
// revision's written_at as writtenAt (the T0 note lists sessions written after the snapshot).
import { existsSync } from 'node:fs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { latestRevisions } from '../ledger/latest.mjs'

const SELECT_USAGE = "SELECT revision, body, written_at FROM rows WHERE lane IN ('session-usage', 'run-cost')"

const parseRow = (record) => ({ ...JSON.parse(record.body), revision: record.revision, writtenAt: record.written_at })

/** { path } → { rows }: latest usage revisions ordered by id. Throws LEDGER_NOT_FOUND for a missing file. */
export const readLedgerUsage = ({ path }) => {
  if (!existsSync(path)) throw new Error(`LEDGER_NOT_FOUND: ${path}`)
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    return { rows: latestRevisions(db.prepare(SELECT_USAGE).all().map(parseRow)) }
  } finally {
    db.close()
  }
}
