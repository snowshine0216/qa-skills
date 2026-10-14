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

const absentIssue = (error) => Number(error?.status) === 404

const requestedKeys = new WeakMap()

/** Pure: the key a bundle was hydrated for, even when the issue payload omits it. */
export const requestedKeyOf = (bundle) => requestedKeys.get(bundle) ?? bundle?.issue?.key ?? null

async function hydrateKeyWithinAsOf(jiraConfig, key, deps, asOf, omitAbsent) {
  try {
    const hydrated = await withHydrateRetry(
      () => hydrateIssue(jiraConfig, key, deps),
      { sleep: deps.sleep },
    )
    assertRevisionWithinAsOf({ issue: hydrated.issue, asOf, issueKey: key })
    requestedKeys.set(hydrated, key)
    return hydrated
  } catch (error) {
    if (omitAbsent && absentIssue(error)) return null
    if (error && typeof error === 'object' && !error.issueKey) error.issueKey = key
    throw error
  }
}

export async function hydrateKeys(jiraConfig, keys, deps, { asOf, omitAbsent = false } = {}) {
  const issues = await runWithSlidingWindow(
    keys.map((key) => () => hydrateKeyWithinAsOf(jiraConfig, key, deps, asOf, omitAbsent)),
    JIRA_HYDRATE_CONCURRENCY,
  )
  return issues.filter(Boolean).sort(byRevisionAndKey)
}
