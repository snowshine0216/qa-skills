import { existsSync, realpathSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'

function canonicalTarget(path) {
  const absolute = resolve(path)
  try { return realpathSync(absolute) }
  catch {
    try { return join(realpathSync(dirname(absolute)), basename(absolute)) }
    catch { return absolute }
  }
}

export function assertSeparateDatabasePaths(reviewPath, applicationPath) {
  if (canonicalTarget(reviewPath) === canonicalTarget(applicationPath)) {
    throw Object.assign(new Error('DATABASE_PATH_CONFLICT'), { code: 'DATABASE_PATH_CONFLICT' })
  }
}

function isApplicationDatabase(path) {
  if (!existsSync(path)) return false
  const { DatabaseSync } = loadNodeSqlite()
  let db
  try {
    db = new DatabaseSync(assertNoLinks(path), { readOnly: true })
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name))
    return tables.has('retained_records') && tables.has('retained_source_revisions')
  } catch { return false }
  finally { db?.close() }
}

export function assertReviewDatabaseTarget(dbPath) {
  if (isApplicationDatabase(dbPath)) {
    throw Object.assign(new Error('APPLICATION_DB_AS_REVIEW_INDEX'), { code: 'APPLICATION_DB_AS_REVIEW_INDEX' })
  }
}
