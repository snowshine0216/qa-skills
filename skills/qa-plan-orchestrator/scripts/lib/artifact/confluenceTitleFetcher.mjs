// The P0 case of the run-trace plan: this module returns null from FIVE
// distinct points and never throws, so every caller — and every observer —
// sees one indistinguishable `null`.
//
// That is why S2's traceStep(classify) is not sufficient on its own here.
// classify() is handed only the RETURNED value, and `null` is byte-identical
// across all five returns; a plain try/catch wrapper is worse still, recording
// `status: "ok"` with the title still missing. The function itself has to
// report which path fired.
//
// The design fork (plan step S4) is resolved by RETURNING the discrimination
// rather than by taking a tracer, a runDir or an onOutcome callback:
//
//   fetchConfluencePageTitleOutcome -> { title, outcome, reason, status }
//   fetchConfluencePageTitle        -> a thin wrapper, `outcome.title`
//
// Three things fall out of that choice. The public export keeps its exact
// `Promise<string|null>` signature and its never-throws contract, so no caller
// changes (pinned by test/artifact/confluenceTitleFetcher.test.mjs). This
// module needs no runDir — it has none, and neither does its caller's
// enrichConfluencePageTitle — so the trace write stays where a runDir is
// actually in scope (phase0/confluenceTitleEnrichment.mjs). And the outcome is
// a value, so classification is a pure function of it and stays table-testable,
// per the plan's "every tag is computed by code, never by an LLM" rule.

/** The six terminal states. Frozen: collapsing any two reproduces the bug. */
export const CONFLUENCE_TITLE_OUTCOMES = Object.freeze({
  OK: 'ok',
  NO_PAGE_ID: 'no_page_id',
  MISSING_ENV: 'missing_env',
  HTTP_ERROR: 'http_error',
  FETCH_THREW: 'fetch_threw',
  NO_TITLE_IN_BODY: 'no_title_in_body',
})

/**
 * Extract the numeric page id from a standard Confluence page URL of the form:
 *   https://<host>/wiki/spaces/<space>/pages/<id>/<slug>
 *
 * Returns null for tinyui (/wiki/x/...) and non-Confluence URLs. Non-fatal.
 */
export function extractPageId(url) {
  if (!url || typeof url !== 'string') return null
  const match = url.match(/\/wiki\/spaces\/[^/]+\/pages\/(\d+)(?:\/|$)/)
  return match ? match[1] : null
}

const outcomeOf = (outcome, reason, { title = null, status = null } = {}) =>
  ({ title, outcome, reason, status })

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

// Path 3 (!res.ok) and path 5 (200 OK, no title) both had the status code in
// hand and both discarded it. A 401 and a 404 are different operator actions.
async function requestTitle(apiUrl, auth) {
  const res = await fetch(apiUrl, {
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
  })
  const status = httpStatus(res)
  if (!res.ok) {
    return outcomeOf(CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR,
      `confluence api returned HTTP ${status ?? 'unknown'} for ${apiUrl}`, { status })
  }
  const body = await res.json()
  const title = typeof body?.title === 'string' && body.title.length > 0 ? body.title : null
  return title
    ? outcomeOf(CONFLUENCE_TITLE_OUTCOMES.OK, `title resolved from ${apiUrl}`, { title, status })
    : outcomeOf(CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY,
      `confluence api returned HTTP ${status ?? 'unknown'} for ${apiUrl} with no usable title field`,
      { status })
}

/**
 * Fetch the Confluence page title, reporting WHICH of the six terminal states
 * was reached. Non-fatal — never throws.
 *
 * @param {string} url
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<{ title: string|null, outcome: string, reason: string, status: number|null }>}
 */
export async function fetchConfluencePageTitleOutcome(url, env) {
  const pageId = extractPageId(url)
  if (!pageId) {
    return outcomeOf(CONFLUENCE_TITLE_OUTCOMES.NO_PAGE_ID,
      `no page id extractable from seed url (tinyui or non-Confluence): ${url ?? '(none)'}`)
  }

  const absent = missingCredentials(env)
  if (absent.length > 0) {
    return outcomeOf(CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV,
      `confluence credentials absent: ${absent.join(', ')}`)
  }

  const apiUrl = `${env.baseUrl.replace(/\/$/, '')}/api/v2/pages/${pageId}`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    return await requestTitle(apiUrl, auth)
  } catch (error) {
    return outcomeOf(CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW,
      `confluence fetch threw for ${apiUrl}: ${describeError(error)}`)
  }
}

/**
 * Fetch the Confluence page title for a given page URL. Non-fatal — returns
 * null on any error.
 *
 * Unchanged by S4: still `Promise<string|null>`, still never throws. It is
 * exactly `outcome.title` — the wrapper adds nothing and hides nothing.
 *
 * @param {string} url
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchConfluencePageTitle(url, env) {
  return (await fetchConfluencePageTitleOutcome(url, env)).title
}
