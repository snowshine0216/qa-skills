// The P0.b case of the BCIN-8194 annotation set, and the exact twin of
// confluenceTitleFetcher's: this module returned null from six distinct points,
// so its caller could not tell "the operator has no credentials" from "this
// issue genuinely has no summary" — and filed BOTH as `no_summary`.
//
// That is not a cosmetic mislabel. On the 2026-07-27 pilot run, nothing loaded
// `.env`, so all three JIRA_* values arrived `undefined`, the credential guard
// returned null, and phase 0 recorded `no_summary` for an issue that has a
// perfectly good summary. The report then read as a fact about the ticket when
// it was a fact about the process. Two true things — the machine had working
// credentials, BCIN-8194 had a summary — were thrown away by one `return null`.
//
// Resolved the same way, deliberately: the function RETURNS its discrimination
// rather than taking a tracer or a callback. The public export keeps its exact
// `Promise<string|null>` signature and its never-throws contract, so no existing
// caller changes; classification of the outcome stays a pure function of a
// value, and therefore table-testable.

/** The six terminal states. Frozen: collapsing any two reproduces the bug. */
export const JIRA_SUMMARY_OUTCOMES = Object.freeze({
  OK: 'ok',
  BAD_KEY: 'bad_key',
  MISSING_ENV: 'missing_env',
  HTTP_ERROR: 'http_error',
  FETCH_THREW: 'fetch_threw',
  NO_SUMMARY_IN_BODY: 'no_summary_in_body',
})

const outcomeOf = (outcome, reason, { summary = null, status = null } = {}) =>
  ({ summary, outcome, reason, status })

const httpStatus = (res) => (Number.isFinite(res?.status) ? res.status : null)

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

// Names the ABSENT credentials, not just "missing env": "apiToken" is
// actionable, "missing env" sends the reader back to the source to find out
// which of the three it was.
function missingCredentials(env) {
  return ['baseUrl', 'email', 'apiToken'].filter((key) => !env?.[key])
}

// The !res.ok path and the 200-with-no-summary path both had the status code in
// hand and both discarded it. A 401 (bad token) and a 404 (wrong key) are
// different operator actions.
async function requestSummary(apiUrl, auth) {
  const res = await fetch(apiUrl, {
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
  })
  const status = httpStatus(res)
  if (!res.ok) {
    return outcomeOf(JIRA_SUMMARY_OUTCOMES.HTTP_ERROR,
      `jira api returned HTTP ${status ?? 'unknown'} for ${apiUrl}`, { status })
  }
  const body = await res.json()
  const found = body?.fields?.summary
  const summary = typeof found === 'string' && found.length > 0 ? found : null
  return summary
    ? outcomeOf(JIRA_SUMMARY_OUTCOMES.OK, `summary resolved from ${apiUrl}`, { summary, status })
    : outcomeOf(JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY,
      `jira api returned HTTP ${status ?? 'unknown'} for ${apiUrl} with no usable summary field`,
      { status })
}

/**
 * Fetch the Jira issue summary, reporting WHICH of the six terminal states was
 * reached. Non-fatal — never throws.
 *
 * The key is validated before the credentials, matching confluenceTitleFetcher's
 * page-id-then-env order: a malformed key is not evidence about the operator's
 * credentials, and blaming them for it sends the reader to the wrong file.
 *
 * @param {string} issueKey  e.g. "BCDA-9155"
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<{ summary: string|null, outcome: string, reason: string, status: number|null }>}
 */
export async function fetchIssueSummaryOutcome(issueKey, env) {
  if (!issueKey || typeof issueKey !== 'string') {
    return outcomeOf(JIRA_SUMMARY_OUTCOMES.BAD_KEY,
      `no usable jira issue key supplied: ${JSON.stringify(issueKey) ?? '(none)'}`)
  }

  const absent = missingCredentials(env)
  if (absent.length > 0) {
    return outcomeOf(JIRA_SUMMARY_OUTCOMES.MISSING_ENV,
      `jira credentials absent: ${absent.join(', ')}`)
  }

  const apiUrl = `${env.baseUrl.replace(/\/$/, '')}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    return await requestSummary(apiUrl, auth)
  } catch (error) {
    return outcomeOf(JIRA_SUMMARY_OUTCOMES.FETCH_THREW,
      `jira fetch threw for ${apiUrl}: ${describeError(error)}`)
  }
}

/**
 * Fetch the Jira issue summary string. Non-fatal: returns null on any error.
 *
 * Used by the qa-plan-orchestrator Phase 0 wiki-retrieval enrichment so the
 * retrieval query is topic-rich rather than just the Jira key.
 *
 * Unchanged: still `Promise<string|null>`, still never throws. It is exactly
 * `outcome.summary` — the wrapper adds nothing and hides nothing.
 *
 * @param {string} issueKey  e.g. "BCDA-9155"
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchIssueSummary(issueKey, env) {
  return (await fetchIssueSummaryOutcome(issueKey, env)).summary
}
