import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'

function rollback(db) {
  try { db.exec('ROLLBACK') }
  catch { /* Closing still releases the connection if rollback itself fails. */ }
}

export function withRecordReadSnapshot(dbPath, read) {
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(assertNoLinks(dbPath), { readOnly: true })
  let active = false
  try {
    db.exec('BEGIN')
    active = true
    const result = read(db)
    db.exec('COMMIT')
    active = false
    return result
  } catch (error) {
    if (active) rollback(db)
    throw error
  } finally { db.close() }
}
