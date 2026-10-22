import { createHash } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest('hex')
export const isFingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
export const unitFingerprint = (unitId) => typeof unitId === 'string' && unitId ? digest(unitId) : undefined
export function findingIdentity(finding) {
  return {
    unit_fingerprints: [...new Set([finding.context?.unit_id, ...(finding.affected_cases ?? []).map((row) => row.id)]
      .map(unitFingerprint).filter(Boolean))],
    observation_fingerprint: digest(JSON.stringify([finding.context?.unit_id ?? null, finding.observation_id])),
  }
}
export function routingMetadata(record) {
  return Array.isArray(record.unit_fingerprints) && record.unit_fingerprints.every(isFingerprint)
    ? { unit_fingerprints: record.unit_fingerprints } : {}
}
export const findingMatchesUnit = (record, unitId) =>
  routingMetadata(record).unit_fingerprints?.includes(unitFingerprint(unitId))
  || record.context?.unit_id === unitId || record.affected_cases?.some((row) => row.id === unitId)
export function failureMatchesUnit(notice, unitId) {
  if (isFingerprint(notice.unit_fingerprint)) return notice.unit_fingerprint === unitFingerprint(unitId)
  return notice.unit_id === unitId || notice.unit_id === 'Unavailable' || /\[REDACTED\]/.test(notice.unit_id ?? '')
}

export function identifyAffectedCases(original = [], redacted = []) {
  return redacted.map((row, index) => ({ id: row.id, name: row.name, unit_fingerprint: unitFingerprint(original[index].id) }))
}
export function mergeAffectedCases(previous = [], current = []) {
  const rows = [...previous, ...current].map((row, index) => {
    const identity = isFingerprint(row.unit_fingerprint) ? row.unit_fingerprint
      : row.id.includes('[REDACTED]') ? `unknown:${index}` : unitFingerprint(row.id)
    return [identity, { id: row.id, name: row.name, ...(isFingerprint(row.unit_fingerprint) ? { unit_fingerprint: row.unit_fingerprint } : {}) }]
  })
  return [...new Map(rows).values()]
}
