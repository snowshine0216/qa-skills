import { classifyCustomer, projectCustomer } from '../inventory/customer.mjs'
import { ownerChanges, projectFeature } from '../inventory/feature.mjs'
import { projectPullRequest } from '../inventory/pull-request.mjs'

const UNCONFIGURED_ACTION = 'Set JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN for a qualified read principal, or replay a retained --source-package.'

function customerProjection({ search, histories, periodStart }) {
  const historyById = new Map(histories.map(history => [history.issueId, history]))
  const observed = search.issues.map(issue => projectCustomer(issue, classifyCustomer(issue, historyById.get(issue.id), periodStart)))
  return { observed, memberUpdates: {} }
}

function featureProjection({ definition, search, histories }) {
  const memberUpdates = Object.fromEntries(histories.filter(history => history.status === 'complete')
    .map(history => [history.issueId, { ownerHistory: ownerChanges(history) }]))
  return { observed: search.issues.map(issue => projectFeature(issue, definition)), memberUpdates }
}

const pullRequestProjection = ({ search }) => ({ observed: search.issues.map(projectPullRequest), memberUpdates: {} })
const PROJECTIONS = { customer: customerProjection, feature: featureProjection, 'pull-request': pullRequestProjection }

function searchGaps(search) {
  if (search.status === 'complete') return []
  if (search.error?.code === 'SOURCE_UNCONFIGURED') return [{ code: 'source-unconfigured', action: UNCONFIGURED_ACTION }]
  return [{ code: `search-${search.status}`, pagesRead: search.pages.length, httpStatus: search.error?.status ?? null,
    omissions: search.omissions ?? [] }]
}

const historyGaps = histories => histories.filter(history => history.status !== 'complete')
  .map(history => ({ code: `history-${history.status}`, issueId: history.issueId, key: history.key }))

const conflictGaps = conflicts => conflicts.map(conflict => ({ code: 'source-event-conflict', sourceKey: conflict.sourceKey,
  action: 'Changed bytes under an accepted immutable source key need a correction or explicit reconciliation.' }))

export function readStatus({ search, histories, conflicts }) {
  if (search.status !== 'complete') return search.pages.length > 0 ? 'partial' : search.status
  const historyComplete = histories.every(history => history.status === 'complete')
  return historyComplete && conflicts.length === 0 ? 'complete' : 'partial'
}

export function projectRead({ definition, search, histories, conflicts, periodStart }) {
  const project = PROJECTIONS[definition.kind]
  return { ...project({ definition, search, histories, periodStart }), searchStatus: search.status,
    status: readStatus({ search, histories, conflicts }),
    gaps: [...searchGaps(search), ...historyGaps(histories), ...conflictGaps(conflicts)] }
}
