import { toEpochMs } from './identity.mjs'
import { NO_PROGRESS_COMMENT_SCHEMA } from './noProgressComment.mjs'

export const NO_PROGRESS_EVIDENCE_SCHEMA = 'no-progress-evidence/v1'
const STATUSES = new Set(['complete', 'incomplete', 'refresh-needed'])

function snapshotAsOf(asOf) {
  return typeof asOf === 'string' && toEpochMs(asOf) != null ? asOf : null
}

function isCompleteDto(dto, asOf) {
  return dto?.schemaVersion === NO_PROGRESS_COMMENT_SCHEMA
    && (dto.state === 'eligible' || dto.state === 'ineligible')
    && dto.asOf === asOf
}

export function buildNoProgressEvidence({ rows, asOf } = {}) {
  const list = Array.isArray(rows) ? rows : []
  const snapshot = snapshotAsOf(asOf)
  const incompleteCount = list.filter((row) => !isCompleteDto(row?.noProgressComment, asOf)).length
  return Object.freeze({
    schemaVersion: NO_PROGRESS_EVIDENCE_SCHEMA,
    status: incompleteCount > 0 ? 'incomplete' : 'complete',
    incompleteCount,
    asOf: snapshot,
  })
}

export function attachNoProgressEvidence(projection) {
  const asOf = projection?.health?.freshness ?? projection?.freshness ?? null
  return {
    ...projection,
    noProgressEvidence: buildNoProgressEvidence({ rows: projection?.rows, asOf }),
  }
}

export function isNoProgressEvidence(value) {
  return value?.schemaVersion === NO_PROGRESS_EVIDENCE_SCHEMA
    && STATUSES.has(value.status)
    && Number.isInteger(value.incompleteCount)
    && value.incompleteCount >= 0
    && (value.asOf == null || toEpochMs(value.asOf) != null)
}

export function noProgressEvidenceFrom(projection) {
  if (isNoProgressEvidence(projection?.noProgressEvidence)) {
    return Object.freeze({ ...projection.noProgressEvidence })
  }
  const rows = Array.isArray(projection?.rows) ? projection.rows : []
  return Object.freeze({
    schemaVersion: NO_PROGRESS_EVIDENCE_SCHEMA,
    status: 'refresh-needed',
    incompleteCount: rows.length,
    asOf: null,
  })
}
