import { preserveDomainMetadata } from './domainMetadata.mjs'
import { CATEGORY_DIRS, recordId } from './model.mjs'
import { isContextId, isContextMetadata, materialContextChanged } from './context.mjs'
import { isFingerprint, routingMetadata, unitFingerprint } from './unitIdentity.mjs'

function canonicalId(original, redacted, records) {
  if (original === undefined) return undefined
  if (records.some((record) => record.record_id === original)) return original
  return original === redacted ? original : unitFingerprint(`qbt-record:${original}`).slice(0, 24)
}
export function canonicalRecordReferences(original, redacted, records) {
  return { record_id: canonicalId(original.record_id, redacted.record_id, records),
    ...(original.related_records ? { related_records: redacted.related_records.map((row, index) => ({ ...row,
      record_id: canonicalId(original.related_records[index].record_id, row.record_id, records) })) } : {}) }
}
function snapshotMetadata(original) {
  return { ...routingMetadata(original),
    ...(isContextMetadata(original.context_fingerprints) ? { context_fingerprints: original.context_fingerprints } : {}),
    ...(isContextId(original.context_id) ? { context_id: original.context_id } : {}),
    ...(isFingerprint(original.observation_fingerprint) ? { observation_fingerprint: original.observation_fingerprint } : {}) }
}
export function restoreFindingMetadata(original, redacted, records, verifiedRunId) {
  const safe = preserveDomainMetadata(original, redacted)
  const acknowledged = records.find((record) => record.record_id === original.record_id && record.category === original.category)
  const related = safe.related_records?.map((row, index) => {
    const source = original.related_records[index]
    return records.some((record) => record.record_id === source.record_id && record.category === source.category)
      ? { ...row, record_id: source.record_id } : row
  })
  return { ...safe, ...snapshotMetadata(original),
    ...(verifiedRunId && original.context?.run_id === verifiedRunId ? { context: { ...safe.context, run_id: verifiedRunId } } : {}),
    ...(acknowledged ? { record_id: acknowledged.record_id,
      ...(original.record_path ? { record_path: `execution-findings/${CATEGORY_DIRS[acknowledged.category]}/${acknowledged.record_id}.md` } : {}) } : {}),
    ...(redacted.affected_cases ? { affected_cases: redacted.affected_cases.map((row, index) => ({ ...row,
      ...(isFingerprint(original.affected_cases[index].unit_fingerprint) ? { unit_fingerprint: original.affected_cases[index].unit_fingerprint } : {}) })) } : {}),
    ...(related ? { related_records: related } : {}),
    ...(redacted.history ? { history: redacted.history.map((row, index) => restoreFindingMetadata(original.history[index], row, records, verifiedRunId)) } : {}) }
}

export function findingRecordId(finding, records) {
  if (finding.record_id) return finding.record_id
  const id = recordId(finding)
  if (records.some((record) => record.record_id === id)) return id
  const { context_fingerprints, ...legacyFinding } = finding
  const legacyId = recordId(legacyFinding)
  const legacy = records.find((record) => record.record_id === legacyId)
  return legacy && !materialContextChanged(legacy, finding) ? legacyId : id
}
