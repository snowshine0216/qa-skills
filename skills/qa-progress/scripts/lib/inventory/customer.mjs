import { epochOf } from './time.mjs'

// Customer RCA membership for the period (spec R01 customer row, AC01).
// A read, label edit or backfill is never a substantive event.
const NON_SUBSTANTIVE_FIELD_IDS = ['labels']
const isResolutionItem = item => item.fieldId === 'resolution'
const isEmpty = value => value === null || value === undefined || value === ''

const itemsAfter = (entries, start) => entries
  .filter(entry => epochOf(entry.created) >= start)
  .sort((left, right) => epochOf(left.created) - epochOf(right.created))
  .flatMap(entry => entry.items ?? [])

export function needsHistory(issue, periodStart) {
  const start = epochOf(periodStart)
  const { created, resolutiondate, updated } = issue.fields
  return epochOf(created) < start && !isEmpty(resolutiondate) && epochOf(updated) >= start
}

function resolvedAtPeriodStart(laterItems, issue, start) {
  const firstResolutionChange = laterItems.find(isResolutionItem)
  if (firstResolutionChange) return !isEmpty(firstResolutionChange.fromString)
  return epochOf(issue.fields.resolutiondate) < start
}

function classifyFromHistory(issue, history, start) {
  if (history?.status !== 'complete') return { membership: 'unknown', reason: `history-${history?.status ?? 'not-read'}` }
  const laterItems = itemsAfter(history.entries, start)
  if (!resolvedAtPeriodStart(laterItems, issue, start)) return { membership: 'member', reason: 'unresolved-at-period-start' }
  if (laterItems.some(item => isResolutionItem(item) && !isEmpty(item.fromString) && isEmpty(Object.hasOwn(item, 'toString') ? item.toString : null))) {
    return { membership: 'member', reason: 'reopened-after-period-start' }
  }
  if (laterItems.some(item => !NON_SUBSTANTIVE_FIELD_IDS.includes(item.fieldId))) {
    return { membership: 'member', reason: 'substantive-follow-through' }
  }
  return { membership: 'excluded', reason: 'only-non-substantive-activity-after-period-start' }
}

export function classifyCustomer(issue, history, periodStart) {
  const start = epochOf(periodStart)
  const created = epochOf(issue.fields?.created)
  if (created === null) return { membership: 'unknown', reason: 'created-field-missing' }
  if (created >= start) return { membership: 'member', reason: 'created-in-period' }
  if (isEmpty(issue.fields.resolutiondate)) return { membership: 'member', reason: 'unresolved-carryover' }
  if (!needsHistory(issue, periodStart)) return { membership: 'excluded', reason: 'resolved-before-period-without-later-activity' }
  return classifyFromHistory(issue, history, start)
}

export const projectCustomer = (issue, classification) => ({ issueId: issue.id, key: issue.key,
  project: issue.fields?.project?.key ?? null, ...classification,
  personalCredit: { state: 'not-established', reason: 'broad-customer-membership-supplies-no-personal-credit' } })
