import { openRecordStore } from '../record-schema.mjs'

export function transaction(dbPath, operation) {
  const db = openRecordStore(dbPath, { busyTimeoutMs: 1000 })
  try {
    db.exec('BEGIN IMMEDIATE')
    const result = operation(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally { db.close() }
}
