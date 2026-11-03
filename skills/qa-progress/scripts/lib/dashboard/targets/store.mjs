import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { openRecordStore } from '../record-schema.mjs'
import { sha256 } from '../source.mjs'
import { isLosslessTextIdentity } from '../record-identity.mjs'
import { declaredTargetUnit } from '../calendar/declared-metrics.mjs'

const datePattern = /^\d{4}-\d{2}-\d{2}$/
function text(value, code) {
  if (typeof value !== 'string' || !value.trim() || !isLosslessTextIdentity(value)) throw Object.assign(new Error(code), { code })
  return value
}
function date(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) throw Object.assign(new Error('INVALID_EFFECTIVE_DATE'), { code: 'INVALID_EFFECTIVE_DATE' })
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error('INVALID_EFFECTIVE_DATE'), { code: 'INVALID_EFFECTIVE_DATE' })
  }
  return value
}
function numeric(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw Object.assign(new Error('INVALID_TARGET_VALUE'), { code: 'INVALID_TARGET_VALUE' })
  return value
}
function declaredUnit(metricId, unit) {
  const declared = declaredTargetUnit(metricId)
  if (declared === null) throw Object.assign(new Error('TARGET_METRIC_UNKNOWN'), { code: 'TARGET_METRIC_UNKNOWN' })
  if (unit !== declared) throw Object.assign(new Error('TARGET_UNIT_MISMATCH'), { code: 'TARGET_UNIT_MISMATCH' })
  return declared
}
function rowValue(row, history) {
  if (!row) return null
  return { metricId: row.metric_id, unit: row.unit, effectiveDate: row.effective_date,
    revision: row.revision, value: JSON.parse(row.value_json), reason: row.reason,
    mutationId: row.mutation_id, committedAt: row.committed_at,
    history: history.map(event => ({ revision: event.event_revision, mutationId: event.mutation_id,
      value: JSON.parse(event.value_json), unit: event.unit, reason: event.reason, committedAt: event.committed_at })) }
}
function readByKey(db, metricId, effectiveDate) {
  const row = db.prepare(`SELECT * FROM metric_targets WHERE metric_id = ? AND effective_date <= ?
    ORDER BY effective_date DESC LIMIT 1`).get(metricId, effectiveDate)
  if (!row) return null
  const history = db.prepare(`SELECT * FROM metric_target_history WHERE metric_id = ? AND effective_date = ?
    ORDER BY event_revision`).all(row.metric_id, row.effective_date)
  return rowValue(row, history)
}
export function readTarget({ dbPath, metricId, effectiveDate }) {
  const id = text(metricId, 'METRIC_ID_REQUIRED'), dateValue = date(effectiveDate)
  const db = openRecordStore(dbPath)
  try { return readByKey(db, id, dateValue) } finally { db.close() }
}
export function listTargetsFromDb(db, metricId = null) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='metric_targets'").get()) return []
  const rows = db.prepare(`SELECT * FROM metric_targets ${metricId ? 'WHERE metric_id = ?' : ''} ORDER BY metric_id, effective_date`)
    .all(...(metricId ? [text(metricId, 'METRIC_ID_REQUIRED')] : []))
  return rows.map(row => rowValue(row, db.prepare(`SELECT * FROM metric_target_history WHERE metric_id = ? AND effective_date = ? ORDER BY event_revision`).all(row.metric_id, row.effective_date)))
}
export function listTargets({ dbPath, metricId = null }) {
  const db = openRecordStore(dbPath)
  try { return listTargetsFromDb(db, metricId) } finally { db.close() }
}
export function saveTarget({ dbPath, metricId, unit, effectiveDate, value, expectedRevision = 0, mutationId, reason, fault = () => {} }) {
  const id = text(metricId, 'METRIC_ID_REQUIRED'), targetUnit = declaredUnit(id, text(unit, 'TARGET_UNIT_REQUIRED')), targetDate = date(effectiveDate)
  const targetValue = numeric(value), mutation = text(mutationId, 'MUTATION_ID_REQUIRED'), explanation = text(reason, 'REASON_REQUIRED')
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw Object.assign(new Error('INVALID_EXPECTED_REVISION'), { code: 'INVALID_EXPECTED_REVISION' })
  const requestHash = sha256(canonicalJson({ id, targetUnit, targetDate, targetValue, expectedRevision, mutation, explanation }))
  const db = openRecordStore(dbPath)
  try {
    db.exec('BEGIN IMMEDIATE')
    const replay = db.prepare('SELECT request_hash, result_json FROM metric_target_history WHERE mutation_id = ?').get(mutation)
    if (replay) {
      if (replay.request_hash !== requestHash) throw Object.assign(new Error('MUTATION_ID_CONFLICT'), { code: 'MUTATION_ID_CONFLICT' })
      const result = JSON.parse(replay.result_json); db.exec('COMMIT'); return result
    }
    const current = db.prepare('SELECT * FROM metric_targets WHERE metric_id = ? AND effective_date = ?').get(id, targetDate)
    if ((current?.revision ?? 0) !== expectedRevision) throw Object.assign(new Error('STALE_REVISION'), { code: 'STALE_REVISION', current: current ? rowValue(current, db.prepare('SELECT * FROM metric_target_history WHERE metric_id = ? AND effective_date = ? ORDER BY event_revision').all(id, targetDate)) : null })
    const revision = expectedRevision + 1, committedAt = new Date().toISOString()
    db.prepare(`INSERT INTO metric_target_history VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`).run(id, targetDate, revision, mutation, requestHash, targetUnit, canonicalJson(targetValue), explanation, committedAt)
    db.prepare(`INSERT INTO metric_targets VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(metric_id, effective_date) DO UPDATE SET revision=excluded.revision, unit=excluded.unit,
      value_json=excluded.value_json, reason=excluded.reason, mutation_id=excluded.mutation_id, committed_at=excluded.committed_at`)
      .run(id, targetDate, revision, targetUnit, canonicalJson(targetValue), explanation, mutation, committedAt)
    const result = rowValue(db.prepare('SELECT * FROM metric_targets WHERE metric_id = ? AND effective_date = ?').get(id, targetDate), db.prepare('SELECT * FROM metric_target_history WHERE metric_id = ? AND effective_date = ? ORDER BY event_revision').all(id, targetDate))
    db.prepare('UPDATE metric_target_history SET result_json = ? WHERE mutation_id = ?').run(canonicalJson(result), mutation)
    fault('before-commit')
    db.exec('COMMIT')
    return result
  } catch (error) { try { db.exec('ROLLBACK') } catch {} throw error } finally { db.close() }
}
