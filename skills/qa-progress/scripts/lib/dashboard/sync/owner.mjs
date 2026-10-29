import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { transaction } from './database.mjs'
import { refreshAttempt } from './transition.mjs'
import { lastSuccess } from './last-success.mjs'

function processAlive(pid) {
  try { process.kill(pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

function interruptOwner(db, executorId, now) {
  const attempts = db.prepare('SELECT attempt_id, request_json FROM sync_attempts WHERE executor_id = ?').all(executorId)
  for (const attempt of attempts) {
    const request = JSON.parse(attempt.request_json)
    const runs = db.prepare(`SELECT * FROM sync_source_runs WHERE attempt_id = ?
      AND state IN ('queued', 'running')`).all(attempt.attempt_id)
    for (const run of runs) {
      const receipt = canonicalJson({ reason: 'EXECUTOR_INTERRUPTED', retryable: true,
        requestedWindow: request.window, lastSuccessful: lastSuccess(db, run.source_key, run.generation),
        action: 'The executor ended. Retry this captured request explicitly.' })
      db.prepare(`UPDATE sync_source_runs SET state = 'interrupted', revision = revision + 1,
        finished_at = ?, receipt_json = ?, terminal_hash = NULL WHERE attempt_id = ? AND source_key = ?`)
        .run(now, receipt, attempt.attempt_id, run.source_key)
    }
    if (runs.length) refreshAttempt(db, attempt.attempt_id, now)
  }
}

export function registerExecutor({ dbPath, executorId, clock }) {
  transaction(dbPath, db => {
    const owners = db.prepare('SELECT * FROM sync_executors').all()
    for (const owner of owners) {
      // PID reuse or inaccessible liveness remains unresolved, never falsely dead.
      if (owner.closed || !processAlive(owner.pid)) interruptOwner(db, owner.executor_id, clock())
    }
    db.prepare('INSERT INTO sync_executors VALUES (?, ?, ?, 0)').run(executorId, process.pid, clock())
  })
}

export function closeExecutor(context) {
  transaction(context.dbPath, db => {
    db.prepare('UPDATE sync_executors SET closed = 1 WHERE executor_id = ?').run(context.executorId)
    interruptOwner(db, context.executorId, context.clock())
  })
}
