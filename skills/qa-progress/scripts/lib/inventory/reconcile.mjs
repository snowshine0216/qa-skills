import { RULE_VERSION } from '../sources/definitions.mjs'

// Pure reconciliation of a new read against the last saved inventory (R01).
// Disappearance appends source state; it never deletes past membership.
const byIssueId = (left, right) => left.issueId.localeCompare(right.issueId, 'en', { numeric: true })
const isKnown = member => member && member.membership !== 'unknown'

function observedMember(current, previous, asOf) {
  const retained = current.membership === 'unknown' && isKnown(previous)
  const classification = retained
    ? { membership: previous.membership, reason: previous.reason, currentClassification: { membership: current.membership, reason: current.reason } }
    : {}
  return { ...current, ...classification, firstSeenAsOf: previous?.firstSeenAsOf ?? asOf, lastSeenAsOf: asOf,
    currentMatch: 'matching', departedAsOf: null }
}

function unobservedMember(previous, searchComplete, asOf, update) {
  const currentMatch = searchComplete ? 'not-matching' : 'unknown'
  const departedAsOf = searchComplete ? previous.departedAsOf ?? asOf : previous.departedAsOf ?? null
  return { ...previous, ...update, currentMatch, departedAsOf }
}

function mergedMembers({ previousMembers, observed, searchComplete, asOf, updates }) {
  const previousById = new Map(previousMembers.map(member => [member.issueId, member]))
  const observedIds = new Set(observed.map(member => member.issueId))
  const seen = observed.map(member => observedMember({ ...member, ...updates[member.issueId] }, previousById.get(member.issueId), asOf))
  const unseen = previousMembers.filter(member => !observedIds.has(member.issueId))
    .map(member => unobservedMember(member, searchComplete, asOf, updates[member.issueId]))
  return [...seen, ...unseen].sort(byIssueId)
}

function inventoryGaps({ read, currentMatches, lastSuccessful }) {
  const zero = currentMatches === 0 ? [{ code: 'zero-current-matches-not-whole-period-zero',
    detail: 'Zero current matches is not a whole-quarter zero; TCMS, freeze and sign-off remain owning gaps.' }] : []
  const retained = read.status === 'complete' ? [] : [{ code: 'last-successful-retained', asOf: lastSuccessful?.asOf ?? null }]
  return [...read.gaps, ...zero, ...retained]
}

export function nextInventory({ previous, definition, read, asOf, receiptRef }) {
  const searchComplete = read.searchStatus === 'complete'
  const complete = read.status === 'complete'
  const members = mergedMembers({ previousMembers: previous?.members ?? [], observed: read.observed, searchComplete,
    asOf, updates: read.memberUpdates })
  const lastSuccessful = complete ? { asOf, receipt: receiptRef } : previous?.lastSuccessful ?? null
  const currentMatches = searchComplete ? read.observed.length : null
  return { schema: 'qa-progress/v1', type: 'inventory', sourceId: definition.sourceId, selection: definition.selection,
    ruleVersion: RULE_VERSION, status: read.status, asOf, receipt: receiptRef, lastSuccessful,
    completeWatermark: complete ? asOf : previous?.completeWatermark ?? null, currentMatches, members,
    claims: { wholePeriodZero: false, personalCredit: 'not-from-membership' },
    gaps: inventoryGaps({ read, currentMatches, lastSuccessful }) }
}
