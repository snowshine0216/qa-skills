import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { openRecordStore } from '../record-schema.mjs'
import { sha256 } from '../source.mjs'
import { answerValue, factsDigest, prNumber, revision, text } from './validate.mjs'

// M4: one durable, idempotent owner answer per merged PR (pattern: targets/store.mjs). Local metrics.sqlite only;
// nothing here writes the progress ledger, GitHub or Jira.
const fail = (code, extra = {}) => { throw Object.assign(new Error(code), { code, ...extra }) }
const historyOf = (db, repository, number) => db.prepare(`SELECT * FROM pr_owner_confirmation_history
  WHERE repository = ? AND number = ? ORDER BY event_revision`).all(repository, number)

function rowValue(row, history) {
  if (!row) return null
  return { repository: row.repository, number: row.number, revision: row.revision, factsDigest: row.facts_digest,
    value: JSON.parse(row.value_json), mutationId: row.mutation_id, committedAt: row.committed_at,
    history: history.map(event => ({ revision: event.event_revision, mutationId: event.mutation_id, factsDigest: event.facts_digest,
      value: JSON.parse(event.value_json), committedAt: event.committed_at })) }
}
const readRow = (db, repository, number) => rowValue(db.prepare(`SELECT * FROM pr_owner_confirmations
  WHERE repository = ? AND number = ?`).get(repository, number), historyOf(db, repository, number))

export function listPrConfirmationsFromDb(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pr_owner_confirmations'").get()) return []
  return db.prepare('SELECT repository, number FROM pr_owner_confirmations ORDER BY repository, number').all()
    .map(row => readRow(db, row.repository, row.number))
}
export function listPrConfirmations({ dbPath }) {
  const db = openRecordStore(dbPath)
  try { return listPrConfirmationsFromDb(db) } finally { db.close() }
}

function request(input) {
  return { repository: text(input.repository, 'REPOSITORY_REQUIRED'), number: prNumber(input.number),
    factsDigest: factsDigest(input.factsDigest), value: answerValue(input.value),
    expectedRevision: revision(input.expectedRevision ?? 0), mutationId: text(input.mutationId, 'MUTATION_ID_REQUIRED') }
}

function insert(db, req, requestHash) {
  const next = req.expectedRevision + 1, committedAt = new Date().toISOString(), encoded = canonicalJson(req.value)
  db.prepare('INSERT INTO pr_owner_confirmation_history VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)')
    .run(req.repository, req.number, next, req.mutationId, requestHash, req.factsDigest, encoded, committedAt)
  db.prepare(`INSERT INTO pr_owner_confirmations VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(repository, number) DO UPDATE SET
    revision=excluded.revision, facts_digest=excluded.facts_digest, value_json=excluded.value_json,
    mutation_id=excluded.mutation_id, committed_at=excluded.committed_at`)
    .run(req.repository, req.number, next, req.factsDigest, encoded, req.mutationId, committedAt)
  const result = readRow(db, req.repository, req.number)
  db.prepare('UPDATE pr_owner_confirmation_history SET result_json = ? WHERE mutation_id = ?').run(canonicalJson(result), req.mutationId)
  return result
}

function commit(db, req, fault) {
  const requestHash = sha256(canonicalJson(req))
  const replay = db.prepare('SELECT request_hash, result_json FROM pr_owner_confirmation_history WHERE mutation_id = ?').get(req.mutationId)
  if (replay) return replay.request_hash === requestHash ? JSON.parse(replay.result_json) : fail('MUTATION_ID_CONFLICT')
  const current = readRow(db, req.repository, req.number)
  if ((current?.revision ?? 0) !== req.expectedRevision) fail('STALE_REVISION', { current })
  const result = insert(db, req, requestHash)
  fault('before-commit')
  return result
}

export function savePrConfirmation({ dbPath, fault = () => {}, ...input }) {
  const req = request(input)
  const db = openRecordStore(dbPath)
  try {
    db.exec('BEGIN IMMEDIATE')
    const result = commit(db, req, fault)
    db.exec('COMMIT')
    return result
  } catch (error) { try { db.exec('ROLLBACK') } catch {} throw error } finally { db.close() }
}
