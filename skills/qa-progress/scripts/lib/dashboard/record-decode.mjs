import { rawVerificationValue, verificationEligibility, verificationSummary } from './records/domain.mjs'
import { selectRetainedSource } from './record-selection.mjs'
import { correctionConflict } from './record-conflict.mjs'

export function decodeRecord(record, sourceRows, historyRows, domain) {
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
