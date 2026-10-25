import { classifyCustomer, projectCustomer } from '../inventory/customer.mjs'
import { ownerChanges, projectFeature } from '../inventory/feature.mjs'
import { projectPullRequest } from '../inventory/pull-request.mjs'
import { projectRtt } from '../inventory/rtt.mjs'
import { projectAiClose } from '../inventory/ai-close.mjs'
import { projectAiLabel } from '../inventory/ai-label.mjs'
import { uniqueByKey } from '../inventory/unique.mjs'
import { QA_PLANS_UNCONFIGURED_ACTION } from '../sources/qa-plans-adapter.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'

function safeRunDiagnostic(error) {
  try {
    assertSafeContent({ error })
    return error
  } catch (cause) {
    if (cause.message !== 'UNSAFE_CONTENT') throw cause
    return 'Skipped run diagnostic omitted because it contains unsafe content.'
  }
}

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
const rttProjection = ({ search }) => ({ observed: search.issues.map(projectRtt), memberUpdates: {},
  qualified: search.qualified === true })
const aiCloseProjection = ({ definition, search }) =>
  ({ observed: uniqueByKey(search.issues).map(issue => projectAiClose(issue, definition)), memberUpdates: {} })
const aiLabelProjection = ({ definition, search }) =>
  ({ observed: uniqueByKey(search.issues).map(issue => projectAiLabel(issue, definition)), memberUpdates: {} })
const qaPlansProjection = ({ search }) => ({ observed: search.issues, memberUpdates: {} })
const PROJECTIONS = { 'qa-plans': qaPlansProjection, customer: customerProjection, feature: featureProjection, 'pull-request': pullRequestProjection, rtt: rttProjection,
  'ai-close': aiCloseProjection, 'ai-label': aiLabelProjection }

function searchGaps(search, unconfiguredAction = UNCONFIGURED_ACTION) {
  if (search.status === 'complete') return []
  if (search.error?.code === 'SOURCE_UNCONFIGURED') return [{ code: 'source-unconfigured', action: unconfiguredAction }]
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

// A read that saves nothing: the last successful snapshot stays current and no
// member is marked departed.
export const failedRead = (read, gap) => ({ observed: [], memberUpdates: {}, searchStatus: 'failed', status: 'failed',
  gaps: [...read.gaps, gap] })

export function projectRead({ definition, search, histories, conflicts, periodStart }) {
  const project = PROJECTIONS[definition.kind]
  const projected = project({ definition, search, histories, periodStart })
  const qaPlans = definition.kind === 'qa-plans'
  const runGaps = (search.skipped ?? []).map(entry => ({ code: 'run-malformed', sourcePath: entry.sourcePath,
    error: safeRunDiagnostic(entry.error) }))
  const gaps = [...searchGaps(search, qaPlans ? QA_PLANS_UNCONFIGURED_ACTION : UNCONFIGURED_ACTION), ...runGaps,
    ...historyGaps(histories), ...conflictGaps(conflicts),
    ...(definition.kind === 'rtt' && search.qualified !== true ? [{ code: 'rtt-source-unqualified',
      action: 'Qualify the remote daily RTT selector before claiming a complete denominator.' }] : [])]
  const status = readStatus({ search, histories, conflicts })
  return { ...projected, searchStatus: search.status, status: status === 'complete' && runGaps.length ? 'partial' : status, gaps }
}
