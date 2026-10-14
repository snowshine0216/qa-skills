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

// Safe when Jira omits the key: falls back to the key the bundle was requested
// under, so a keyless payload sorts and is later reported by that key.
function byRevisionAndKey(left, right) {
  const leftRevision = String(left.issue?.fields?.updated ?? '')
  const rightRevision = String(right.issue?.fields?.updated ?? '')
  return leftRevision.localeCompare(rightRevision)
    || String(requestedKeyOf(left) ?? '').localeCompare(String(requestedKeyOf(right) ?? ''))
}

const absentIssue = (error) => Number(error?.status) === 404

const FATAL_STATUS = new Set([401, 403, 429])
const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT'])

/**
 * Pure: a 5xx or a timeout may be isolated to its issue. 401/403/429,
 * connection, DNS and TLS errors (and anything unclassified) fail the hour.
 */
export function isIsolatableTransportError(error) {
  const status = Number(error?.status)
  if (FATAL_STATUS.has(status)) return false
  if (status >= 500 && status <= 599) return true
  const code = error?.code ?? error?.cause?.code
  if (TIMEOUT_CODES.has(code)) return true
  return error?.name === 'TimeoutError' || error?.name === 'AbortError'
}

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
    if (error && typeof error === 'object') {
      if (!error.issueKey) error.issueKey = key
      error.isolatable = isIsolatableTransportError(error) // only after withHydrateRetry gave up
    }
    throw error
  }
}

export async function hydrateKeys(jiraConfig, keys, deps, { asOf, omitAbsent = false, onIsolatedFailure = null } = {}) {
  const hydrate = (key) => hydrateKeyWithinAsOf(jiraConfig, key, deps, asOf, omitAbsent).catch((error) => {
    if (!onIsolatedFailure || !error?.isolatable) throw error
    onIsolatedFailure(key, error)
    return null
  })
  const issues = await runWithSlidingWindow(
    keys.map((key) => () => hydrate(key)),
    JIRA_HYDRATE_CONCURRENCY,
  )
  return issues.filter(Boolean).sort(byRevisionAndKey)
}
