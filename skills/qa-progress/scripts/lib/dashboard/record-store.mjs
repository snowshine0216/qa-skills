import { attributionReadExtension } from './quality/read-state.mjs'
import { featureReadExtension } from './feature-execution/read-state.mjs'
import { assertFeatureRecordDomains, writableFeatureRecord } from './feature-execution/record-domain.mjs'
import { rcaScopeSources } from './rca/acquisition-scope.mjs'
import { assertRcaRecordDomains, writableRcaRecord } from './rca/record-domain.mjs'
import { latestPrRead } from './records/pr-read.mjs'
import { acquiredPrSelection } from './pr-measures/provenance.mjs'
import { qualifyScriptRecord } from './script-outcomes/retained.mjs'
import { readQualifiedRttRecord } from './rtt/retained.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { admitSources } from './index.mjs'
import { sha256 } from './source.mjs'
import { correctionValue, rawVerificationValue, verificationEligibility, verificationSummary } from './records/domain.mjs'
import { openRecordStore } from './record-schema.mjs'
import { selectRetainedSource } from './record-selection.mjs'
import { correctionConflict } from './record-conflict.mjs'
import { isLosslessTextIdentity } from './record-identity.mjs'
import { withRecordReadSnapshot } from './record-read-snapshot.mjs'
import { losslessReason } from './record-validation.mjs'
import { normalizeSourceCoverage } from './calendar/coverage.mjs'
import { readSourceEnvelopes, retainSourceEnvelope } from './calendar/source-envelopes.mjs'
import { listTargetsFromDb } from './targets/store.mjs'

export function applicationPaths(root) {
  return { dbPath: resolveAuthoritativeOutputPath(root, 'qa-progress/dashboard/metrics.sqlite') }
}
function insertRevision(db, source, item) {
  const persistedItem = JSON.parse(JSON.stringify(item))
  const encoded = canonicalJson(persistedItem)
  const exists = db.prepare(`SELECT 1 FROM retained_source_revisions
    WHERE record_id = ? AND source_id = ? AND item_sha256 = ?`).get(item.id, source.id, sha256(encoded))
  if (exists) return
  const current = db.prepare('SELECT revision FROM retained_records WHERE id = ?').get(item.id)
  const sourceRevision = (db.prepare(`SELECT COALESCE(MAX(source_revision), 0) AS value
    FROM retained_source_revisions WHERE record_id = ?`).get(item.id).value) + 1
  db.prepare(`INSERT INTO retained_source_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(persistedItem.id, sourceRevision, source.id, source.path, source.sha256, sha256(encoded),
      persistedItem.observedAt ?? null, encoded)
  if (!current) {
    db.prepare('INSERT INTO retained_records VALUES (?, 1, ?, ?, ?, ?, NULL)')
      .run(persistedItem.id, persistedItem.stream, persistedItem.kind, persistedItem.key, sourceRevision)
    return
  }
  db.prepare(`UPDATE retained_records SET revision = revision + 1, stream = ?, kind = ?,
    record_key = ?, current_source_revision = ? WHERE id = ?`)
    .run(persistedItem.stream, persistedItem.kind, persistedItem.key, sourceRevision, persistedItem.id)
}

// Caller owns the surrounding transaction, including any durable receipt.
export function retainApplicationSource(db, source, coverageNormalizer = normalizeSourceCoverage) {
  assertFeatureRecordDomains(db, source)
  assertRcaRecordDomains(db, source)
  retainSourceEnvelope(db, source, coverageNormalizer)
  for (const item of source.items) insertRevision(db, source, item)
}

export async function admitApplicationRecords({ root, sources, dbPath,
  coverageNormalizer = normalizeSourceCoverage, fault = () => {} }) {
  const admitted = await admitSources(root, sources)
  const db = openRecordStore(dbPath)
  try {
    db.exec('BEGIN IMMEDIATE')
    for (const source of admitted.accepted) {
      retainApplicationSource(db, source, coverageNormalizer)
    }
    fault('before-commit')
    db.exec('COMMIT')
    return { accepted: admitted.accepted.length, rejected: admitted.rejected }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally { db.close() }
}

function decodeRecord(record, sourceRows, historyRows, domain) {
  const selection = domain ?? selectRetainedSource(sourceRows)
  const correction = !domain && record.correction_json ? JSON.parse(record.correction_json) : null
  const rawValue = selection.rawValue
  const effectiveValue = correction?.value ?? rawValue
  const baselineSource = correction?.sourceRevision ?
    sourceRows.find(row => row.source_revision === correction.sourceRevision) : null
  const baselineRawValue = baselineSource ? rawVerificationValue(JSON.parse(baselineSource.item_json)) : rawValue
  const baseline = correction?.baseline ?? { state: baselineSource ? 'resolved' : selection.state,
    rawValue: baselineRawValue, sourceRevisions: baselineSource ? [baselineSource.source_revision] : [] }
  const identity = selection.identity
  const eligibility = verificationEligibility({ selection, identity, eventTime: selection.eventTime })
  const result = {
    id: record.id, key: selection.key ?? record.record_key, stream: selection.stream ?? record.stream,
    kind: selection.kind ?? record.kind,
    revision: record.revision, rawValue, effectiveValue,
    identity, selection: { state: selection.state, reason: selection.reason,
      currentRevision: selection.currentRevision, candidates: selection.candidates },
    conflict: correctionConflict({ correction, baseline, selection, rawValue, effectiveValue }),
    eventTime: selection.eventTime, observedAt: selection.observedAt, eligibility,
    evidence: selection.evidence,
    sourceRevisions: sourceRows.map(row => ({ revision: row.source_revision, sourceId: row.source_id,
      sourcePath: row.source_path, sourceSha256: row.source_sha256, item: JSON.parse(row.item_json) })),
    history: historyRows.map(row => ({ revision: row.event_revision, mutationId: row.mutation_id,
      action: row.action, value: row.value_json ? JSON.parse(row.value_json) : null,
      reason: row.reason, committedAt: row.committed_at })),
  }
  return { ...result, summary: verificationSummary(result) }
}

export function readRetainedRecord({ dbPath, recordId }) {
  const id = opaqueIdentity(recordId, 'RECORD_REQUIRED', 'INVALID_RECORD_ID')
  return withRecordReadSnapshot(dbPath, db => recordFromDb(db, id))
}

export function listRetainedRecords({ dbPath }) {
  return withRecordReadSnapshot(dbPath, db => db.prepare('SELECT id FROM retained_records ORDER BY id').all()
    .map(row => recordFromDb(db, row.id)))
}

export function readCalendarEvidence({ dbPath }) {
  return withRecordReadSnapshot(dbPath, db => {
    const base = {
      records: db.prepare('SELECT id FROM retained_records ORDER BY id').all()
        .map(row => recordFromDb(db, row.id)),
      sources: rcaScopeSources(db, readSourceEnvelopes(db)), ...featureReadExtension(db), ...attributionReadExtension(db),
    }
    const targets = listTargetsFromDb(db)
    return targets.length ? { ...base, targets } : base
  })
}

function recordFromDb(db, recordId) {
  const record = db.prepare('SELECT * FROM retained_records WHERE id = ?').get(recordId)
  if (!record) return null
  const sourceRows = db.prepare(`SELECT * FROM retained_source_revisions
    WHERE record_id = ? ORDER BY source_revision`).all(recordId)
  const historyRows = db.prepare(`SELECT * FROM retained_correction_history
    WHERE record_id = ? ORDER BY event_revision`).all(recordId)
  const prRead = latestPrRead(db)
  const domain = prRead?.provenance?.length ?
    acquiredPrSelection(recordId, sourceRows, readSourceEnvelopes(db), prRead) : null
  const decoded = readQualifiedRttRecord(db, decodeRecord(record, sourceRows, historyRows, domain))
  if (decoded.kind === 'pull-request') return { ...decoded, prRead }
  return decoded.kind === 'job-outcome' ? qualifyScriptRecord(decoded, readSourceEnvelopes(db)) : decoded
}
function opaqueIdentity(value, requiredCode, invalidCode) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(requiredCode), { code: requiredCode })
  if (!isLosslessTextIdentity(value)) throw Object.assign(new Error(invalidCode), { code: invalidCode })
  return value
}

function mutateRetainedRecord({ dbPath, recordId, expectedRevision, mutationId, value, reason,
  action, fault = () => {} }) {
  const id = opaqueIdentity(recordId, 'RECORD_REQUIRED', 'INVALID_RECORD_ID')
  const mutation = opaqueIdentity(mutationId, 'MUTATION_ID_REQUIRED', 'INVALID_MUTATION_ID')
  const explanation = losslessReason(reason)
  const correctedValue = correctionValue(action, value)
  const requestHash = sha256(canonicalJson({ action, id, expectedRevision, mutation,
    value: correctedValue, reason: explanation }))
  const db = openRecordStore(dbPath)
  let result
  try {
    db.exec('BEGIN IMMEDIATE')
    const replay = db.prepare(`SELECT request_hash, result_json FROM retained_correction_history
      WHERE mutation_id = ?`).get(mutation)
    if (replay) {
      if (replay.request_hash !== requestHash) throw Object.assign(new Error('MUTATION_ID_CONFLICT'), { code: 'MUTATION_ID_CONFLICT' })
      result = JSON.parse(replay.result_json)
      db.exec('COMMIT')
      return result
    }
    const record = db.prepare(`SELECT revision, correction_json, current_source_revision
      FROM retained_records WHERE id = ?`).get(id)
    if (!record) throw Object.assign(new Error('RECORD_NOT_FOUND'), { code: 'RECORD_NOT_FOUND' })
    if (record.revision !== expectedRevision) throw Object.assign(new Error('STALE_REVISION'), {
      code: 'STALE_REVISION', current: recordFromDb(db, id),
    })
    const live = writableFeatureRecord(writableRcaRecord(recordFromDb(db, id)), correctedValue, action)
    if (action === 'clear' && !record.correction_json) throw Object.assign(new Error('NO_ACTIVE_CORRECTION'), { code: 'NO_ACTIVE_CORRECTION' })
    if (live.kind === 'pull-request' || (action === 'correct' && (['job-outcome','feature-candidate'].includes(live.kind) !== (typeof correctedValue === 'object')))) throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
    const revision = record.revision + 1
    db.prepare(`INSERT INTO retained_correction_history
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`)
      .run(id, revision, mutation, requestHash, action, correctedValue == null ? null : canonicalJson(correctedValue),
        explanation, new Date().toISOString())
    db.prepare('UPDATE retained_records SET revision = ?, correction_json = ? WHERE id = ?')
      .run(revision, action === 'clear' ? null : canonicalJson({ field: 'outcome', value: correctedValue,
        ...(live.selection.currentRevision == null ? {} : { sourceRevision: live.selection.currentRevision }),
        baseline: { state: live.selection.state, rawValue: live.rawValue,
          sourceRevisions: live.selection.candidates.map(candidate => candidate.revision) } }), id)
    result = recordFromDb(db, id)
    db.prepare('UPDATE retained_correction_history SET result_json = ? WHERE mutation_id = ?')
      .run(canonicalJson(result), mutation)
    fault('before-commit')
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally { db.close() }
  return result
}
export function correctRetainedRecord(options) {
  return mutateRetainedRecord({ ...options, action: 'correct' })
}
export function clearRetainedCorrection(options) {
  return mutateRetainedRecord({ ...options, action: 'clear' })
}
