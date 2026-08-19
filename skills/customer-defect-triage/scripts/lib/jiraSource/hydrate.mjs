import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { assertRevisionWithinAsOf } from './asOf.mjs'
import { JIRA_HYDRATE_CONCURRENCY } from './constants.mjs'
import { withHydrateRetry } from './retry.mjs'

async function hydrateIssue(jiraConfig, issueKey, deps) {
  const issue = await deps.getIssue(jiraConfig, issueKey)
  const [comments, changelog] = await Promise.all([
    deps.getAllIssueComments(jiraConfig, issueKey),
    deps.getAllIssueChangelog(jiraConfig, issueKey),
  ])
  return { issue, comments, changelog }
}

function byRevisionAndKey(left, right) {
  const leftRevision = left.issue?.fields?.updated ?? ''
  const rightRevision = right.issue?.fields?.updated ?? ''
  return leftRevision.localeCompare(rightRevision) || left.issue.key.localeCompare(right.issue.key)
}

async function hydrateKeyWithinAsOf(jiraConfig, key, deps, asOf) {
  const hydrated = await withHydrateRetry(
    () => hydrateIssue(jiraConfig, key, deps),
    { sleep: deps.sleep },
  )
  assertRevisionWithinAsOf({ issue: hydrated.issue, asOf, issueKey: key })
  return hydrated
}

export async function hydrateKeys(jiraConfig, keys, deps, { asOf } = {}) {
  const issues = await runWithSlidingWindow(
    keys.map((key) => () => hydrateKeyWithinAsOf(jiraConfig, key, deps, asOf)),
    JIRA_HYDRATE_CONCURRENCY,
  )
  return [...issues].sort(byRevisionAndKey)
}
