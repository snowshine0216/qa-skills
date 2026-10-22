import { createHash } from 'node:crypto'
import { isFingerprint } from './unitIdentity.mjs'

const identityFields = ['mode', 'environment', 'project', 'build', 'url', 'username', 'role', 'source_revision', 'source_shard', 'object_state']
const proofFields = [...identityFields, 'object_names']
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const redacted = (value) => /\[REDACTED\]/.test(String(value))
const objectPlaceholders = Object.freeze(['unavailable', 'not observed', 'not observed yet.',
  'unavailable — not observed yet.', 'unavailable — not present in the historical artifact.',
  'unavailable — exact object name not supplied', 'unavailable — exact object name not supplied.'])
function missing(value, field) {
  const text = String(value).trim().toLowerCase()
  if (field === 'object_names') return objectPlaceholders.includes(text)
  return /^(?:unavailable(?:\s+[—–-]\s+.+)?|not observed(?: yet)?\.?)$/.test(text) || text === `<${field}>`
}
const known = (value, field) => value !== undefined && value !== null && String(value).trim() !== ''
  && !redacted(value) && !missing(value, field)
export const isContextId = (value) => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value)
export const isContextMetadata = (value) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.entries(value).every(([field, hash]) => proofFields.includes(field) && isFingerprint(hash))
export function contextFingerprints(finding) {
  const fields = identityFields.filter((field) => known(finding.context?.[field], field))
    .map((field) => [field, digest(finding.context[field])])
  const knownObjects = (finding.object_names ?? []).filter((name) => known(name, 'object_names'))
  const objects = knownObjects.length ? [['object_names', digest(knownObjects.sort())]] : []
  return Object.fromEntries([...fields, ...objects])
}
export const contextProof = (record) => isContextMetadata(record.context_fingerprints)
  ? record.context_fingerprints : contextFingerprints(record)
export function contextIdentity(record) {
  if (isContextMetadata(record.context_fingerprints)) return digest(proofFields.map((field) => record.context_fingerprints[field] ?? null)).slice(0, 24)
  return digest([...identityFields.filter((field) => field !== 'source_shard' || record.context?.source_shard !== undefined)
    .map((field) => record.context?.[field] ?? null), [...(record.object_names ?? [])].sort()]).slice(0, 24)
}
export function materialContextChanged(previous, finding) {
  if (!previous) return false
  const before = contextProof(previous)
  const after = contextProof(finding)
  if (proofFields.some((field) => before[field] && after[field] && before[field] !== after[field])) return true
  if (isContextMetadata(previous.context_fingerprints)) return false
  return identityFields.some((field) => after[field] && redacted(previous.context?.[field]))
    || Boolean(after.object_names && previous.object_names?.some(redacted))
}
export function recipeBase(previous, finding) {
  if (!materialContextChanged(previous, finding)) return previous
  return { record_id: previous.record_id, title: previous.title, category: previous.category,
    created_at: previous.created_at, affected_cases: previous.affected_cases, history: previous.history }
}
