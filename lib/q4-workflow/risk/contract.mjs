import { actualInstant, meaningful } from '../review/contract.mjs'
import { stringIds, validClock, unknown } from '../progress/contract.mjs'
import { safeId } from '../evidence/safety.mjs'
export function validateConcern(facts, id) {
  const coverage = facts?.coverage
  if (facts?.materialConflicts !== undefined && !Array.isArray(facts.materialConflicts)) throw new Error('INVALID_CONCERN')
  if (!facts || !stringIds(facts.jiraKeys) || !Array.isArray(facts.workIds) || facts.workIds.some(item => !meaningful(item) || item === id) ||
    facts.jiraKeys.includes(id) || ![facts.unresolved, facts.consumption, facts.scheduled].every(value => typeof value === 'boolean' || unknown(value)) ||
    !coverage || !meaningful(coverage.status) || typeof coverage.completeHistory !== 'boolean' || !Array.isArray(coverage.omissions) ||
    !Array.isArray(coverage.jiraKeys) || !Array.isArray(coverage.progressIds) || new Set(coverage.progressIds).size !== coverage.progressIds.length ||
    !validClock(coverage.from) || !validClock(coverage.through) || !validClock(facts.creation?.actualAt) ||
    (facts.blockerId !== null && !meaningful(facts.blockerId))) throw new Error('INVALID_CONCERN')
  coverage.progressIds.forEach(safeId)
}
