import { withRecordReadSnapshot } from '../record-read-snapshot.mjs'

export function attemptFromDb(db, id) {
  const row = db.prepare('SELECT * FROM sync_attempts WHERE attempt_id = ?').get(id)
  if (!row) return null
  const sources = db.prepare('SELECT * FROM sync_source_runs WHERE attempt_id = ? ORDER BY source_key').all(id)
    .map(run => ({ sourceKey: run.source_key, generation: run.generation, revision: run.revision,
      state: run.state, startedAt: run.started_at, finishedAt: run.finished_at,
      receipt: run.receipt_json ? JSON.parse(run.receipt_json) : null }))
  return { attemptId: row.attempt_id, request: JSON.parse(row.request_json),
    parentAttemptId: row.parent_attempt_id, revision: row.revision, state: row.state,
    createdAt: row.created_at, finishedAt: row.finished_at, sources }
}

export function listAttempts(dbPath) {
  return withRecordReadSnapshot(dbPath, db => db.prepare(
    'SELECT attempt_id FROM sync_attempts ORDER BY rowid DESC',
  ).all().map(row => attemptFromDb(db, row.attempt_id)))
}

// The {id, sha256} of every source whose envelope is retained; the default Sync set unticks those files.
export function retainedSourceRefs(dbPath) {
  return withRecordReadSnapshot(dbPath, db => db.prepare(
    'SELECT DISTINCT source_id AS id, source_sha256 AS sha256 FROM retained_source_envelopes',
  ).all().map(row => ({ id: row.id, sha256: row.sha256 })))
}
