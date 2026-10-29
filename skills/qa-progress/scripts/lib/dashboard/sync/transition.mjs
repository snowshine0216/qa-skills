import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { retainApplicationSource } from '../record-store.mjs'
import { aggregate, digest, terminal, syncError } from './contract.mjs'
import { transaction } from './database.mjs'
import { attemptFromDb } from './read.mjs'
import { lastSuccess } from './last-success.mjs'

export function refreshAttempt(db, id, now) {
  const attempt = attemptFromDb(db, id)
  const state = aggregate(attempt.sources)
  db.prepare('UPDATE sync_attempts SET state = ?, revision = revision + 1, finished_at = ? WHERE attempt_id = ?')
    .run(state, terminal(state) ? now : null, id)
}

export function markRunning({ dbPath, executorId, clock }, id, sourceKey) {
  return transaction(dbPath, db => {
    const owner = db.prepare('SELECT executor_id FROM sync_attempts WHERE attempt_id = ?').get(id)
    if (owner?.executor_id !== executorId) throw syncError('EXECUTOR_MISMATCH')
    const changed = db.prepare(`UPDATE sync_source_runs SET state = 'running', revision = revision + 1,
      started_at = ? WHERE attempt_id = ? AND source_key = ? AND state = 'queued'`)
      .run(clock(), id, sourceKey)
    if (!changed.changes) return null
    refreshAttempt(db, id, clock())
    return attemptFromDb(db, id).sources.find(source => source.sourceKey === sourceKey)
  })
}

export function completeSource({ dbPath, executorId, clock, fault = () => {} },
  { attemptId, sourceKey, expectedRevision, state, source = null, receipt }) {
  const hash = digest({ state, source, receipt })
  return transaction(dbPath, db => {
    const row = db.prepare('SELECT * FROM sync_source_runs WHERE attempt_id = ? AND source_key = ?')
      .get(attemptId, sourceKey)
    if (!row) throw syncError('SOURCE_RUN_NOT_FOUND')
    if (terminal(row.state)) {
      if (row.terminal_hash !== hash) throw syncError('TERMINAL_RESULT_CONFLICT')
      return JSON.parse(row.receipt_json)
    }
    const owner = db.prepare('SELECT executor_id FROM sync_attempts WHERE attempt_id = ?').get(attemptId)
    if (owner.executor_id !== executorId || row.revision !== expectedRevision) throw syncError('STALE_SOURCE_RUN')
    const fence = db.prepare('SELECT * FROM sync_source_fences WHERE source_key = ?').get(sourceKey)
    const owns = fence.generation === row.generation && fence.owner_attempt_id === attemptId
    const result = owns ? { ...receipt, lastSuccessful: lastSuccess(db, sourceKey, row.generation) } : { reason: 'NEWER_SOURCE_ATTEMPT', retryable: false,
      supersededBy: fence.owner_attempt_id, action: 'A newer request owns this source, including other ranges.' }
    if (owns && source) retainApplicationSource(db, source)
    db.prepare(`UPDATE sync_source_runs SET state = ?, revision = revision + 1, finished_at = ?,
      receipt_json = ?, terminal_hash = ? WHERE attempt_id = ? AND source_key = ?`)
      .run(owns ? state : 'superseded', clock(), canonicalJson(result), hash, attemptId, sourceKey)
    refreshAttempt(db, attemptId, clock())
    fault('before-source-commit')
    return result
  })
}
