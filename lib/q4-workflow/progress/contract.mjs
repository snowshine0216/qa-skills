import { actualInstant, meaningful } from '../review/contract.mjs'
import { safeId } from '../evidence/safety.mjs'
export const unknown = value => value?.state === 'unknown' && meaningful(value.reason)
export const validClock = value => actualInstant(value) || unknown(value)
export function stringIds(value) {
  return Array.isArray(value) && value.length > 0 && value.every(meaningful) && new Set(value).size === value.length
}
export function validateProgress(facts, id) {
  if (!facts || !meaningful(facts.concernId) || !stringIds(facts.jiraKeys) || !meaningful(facts.classification) ||
    !meaningful(facts.description) || !validClock(facts.actualAt)) throw new Error('INVALID_PROGRESS')
  safeId(facts.concernId)
  if (id && (id === facts.concernId || facts.jiraKeys.includes(id) || facts.fcReference?.id === id)) throw new Error('IDENTITY_CONFLICT')
  if (facts.materialConflicts !== undefined && !Array.isArray(facts.materialConflicts)) throw new Error('INVALID_PROGRESS')
}
