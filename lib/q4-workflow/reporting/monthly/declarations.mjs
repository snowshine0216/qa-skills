import { actualInstant } from '../../review/contract.mjs'

export const unknown = reason => ({ state: 'unknown', reason })
export function reviewAtCutoff(review, asOf) {
  return review?.state === 'accepted' && actualInstant(review.reviewedAt) && Date.parse(review.reviewedAt) <= Date.parse(asOf) ?
    structuredClone(review) : { state: 'unknown', reason: 'No exact accepted inventory review at report asOf' }
}
export function scorecardDeclaration(goal, asOf, review) {
  const records = goal.records.filter(record => record.state === 'reviewed' && record.metadata?.scorecard &&
    actualInstant(record.asOf) && Date.parse(record.asOf) <= Date.parse(asOf))
  return review?.state === 'accepted' && !goal.gaps.length && records.length === 1 ? records[0] : null
}
export function declaredFact(value, reason) {
  const valid = value && ['known', 'unknown', 'not-applicable'].includes(value.state) && typeof value.provenance === 'string' &&
    (value.state === 'known' ? ['number', 'string', 'boolean'].includes(typeof value.value) &&
      (typeof value.value !== 'number' || Number.isFinite(value.value)) : typeof value.reason === 'string')
  return valid ? structuredClone(value) : unknown(reason)
}
export function declaredHistory(goals, asOf, review) {
  const records = goals.map(goal => scorecardDeclaration(goal, asOf, review)).filter(Boolean)
  const trends = ['October', 'November', 'December'].map(month => {
    const declarations = records.flatMap(record => (record.metadata.scorecard.trends ?? []).filter(row => row.month === month &&
      actualInstant(row.asOf) && Date.parse(row.asOf) <= Date.parse(asOf)).map(row =>
      ({ ...structuredClone(row), recordId: record.id, sourceIds: [...record.sourceIds], value: declaredFact(row.value, 'Unknown trend value') })))
    return { month, state: declarations.length ? 'source-declared' : 'unknown', declarations,
      reason: 'Retained imported series; compatibility and attainment are not independently evaluated' }
  })
  const declarations = records.flatMap(record => (record.metadata.scorecard.milestones ?? []).filter(row =>
    actualInstant(row.actualAt) && Date.parse(row.actualAt) <= Date.parse(asOf) && typeof row.target === 'string').map(row =>
    ({ ...structuredClone(row), recordId: record.id, sourceIds: [...record.sourceIds] })))
  return { trends, milestones: { state: declarations.length ? 'source-declared' : 'unknown', declarations,
    reason: 'Actual imported owner evidence or unknown; planning dates do not establish milestones' } }
}
