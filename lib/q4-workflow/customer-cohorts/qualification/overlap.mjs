import { timeline } from '../history/timeline.mjs'
import { within } from './cohorts.mjs'
import { sourceUsable, mappingUsable } from '../history/mapping.mjs'
import { historyComplete } from '../history/completeness.mjs'
import { actualInstant } from '../../review/contract.mjs'

function qualification(fields, mapping) {
  if (!fields || !['issueType', 'affectedCustomers', 'assignee', 'product'].every(key => Object.hasOwn(fields, key)) ||
    !Array.isArray(fields.affectedCustomers) || !Object.hasOwn(mapping.products, fields.product)) return 'unknown'
  return fields.issueType === 'Defect' && fields.affectedCustomers.length > 0 &&
    fields.assignee === 'xuyin_mstr' && mapping.products[fields.product].consumption === true ? 'eligible' : 'ineligible'
}

export function overlap(issue, snapshot, period, cutoff) {
  if (!actualInstant(issue.created) || issue.creationSource?.authoritative !== true ||
    !sourceUsable(snapshot, issue.creationSource.sourceId) || issue.history?.authoritative !== true ||
    !sourceUsable(snapshot, issue.history.sourceId) || !mappingUsable(snapshot)) return { state: 'unknown', reason: 'Historical authority missing' }
  if (!['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'].includes(issue.project)) return { state: 'ineligible' }
  const states = timeline(issue), end = Date.parse(cutoff), startState = states.findLast(state => Date.parse(state.at) <= Date.parse(period.start))
  const candidates = [...(startState ? [{ ...startState, at: period.start }] : []), ...states.filter(state => within(state.at, period.start, period.end))]
    .filter(state => Date.parse(state.at) <= end)
  const found = candidates.find(state => qualification(state.fields, snapshot.mapping) === 'eligible')
  if (found) {
    const firstKnown = Date.parse(found.at) === Date.parse(issue.created) || historyComplete(issue, snapshot, found.at)
    return { state: 'eligible', at: found.at, firstQualifyingKnown: firstKnown,
      product: firstKnown ? found.fields.product : null, severity: firstKnown ? found.fields.severity ?? null : null,
      scheduled: firstKnown ? found.fields.scheduled ?? null : null, escalated: found.fields.escalated ?? null,
      regression: found.fields.regression ?? null }
  }
  return historyComplete(issue, snapshot, cutoff) && candidates.length &&
    candidates.every(state => qualification(state.fields, snapshot.mapping) === 'ineligible') ? { state: 'ineligible' } :
    { state: 'unknown', reason: 'Historical overlap not established' }
}

export function qualify(issue, snapshot, period, cutoff) {
  if (actualInstant(issue.created) && !within(issue.created, period.start, period.end)) return { state: 'outside-quarter' }
  return overlap(issue, snapshot, period, cutoff)
}
