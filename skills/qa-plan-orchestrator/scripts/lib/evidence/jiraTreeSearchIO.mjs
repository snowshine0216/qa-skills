const MAX_RESULTS = 200
const absent = config => ['baseUrl', 'email', 'token'].filter(name => !config?.[name])
const describeError = error => error instanceof Error ? `${error.name}: ${error.message}` : `non-Error thrown: ${String(error)}`
const failure = (reason, page_ledger = []) => ({ issues: [], pagination: { complete: false, page_ledger }, failures: [{ scope: 'search', reason }] })
const headersFor = config => ({ Authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString('base64')}`, Accept: 'application/json' })
const searchUrl = (config, jql, token) => `${String(config.baseUrl).replace(/\/+$/, '')}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&fields=${encodeURIComponent('created,updated,issuetype,description,comment')}&maxResults=${MAX_RESULTS}${token ? `&nextPageToken=${encodeURIComponent(token)}` : ''}`

/** I/O: cursor-complete Jira search rows, with fail-closed pagination. */
export async function fetchJiraTreeSearch({ jql, config, fetchImpl = fetch }) {
  const missing = absent(config)
  if (missing.length > 0) return failure(`jira credentials absent: ${missing.join(', ')}`)
  try {
    const issues = []; const page_ledger = []; const seenKeys = new Set(); const seenTokens = new Set(); let token = null; let page = 1
    do {
      const response = await fetchImpl(searchUrl(config, jql, token), { headers: headersFor(config) })
      if (!response?.ok) return failure(`jira search returned HTTP ${response?.status ?? 'unknown'}`, page_ledger)
      const body = await response.json(); const received = Array.isArray(body?.issues) ? body.issues : []
      if (typeof body?.isLast !== 'boolean') return failure('jira search cursor response has no isLast completion flag', page_ledger)
      if (received.length === 0 && !body.isLast) return failure('jira search returned an absent page before cursor completion', page_ledger)
      if (received.some(issue => seenKeys.has(issue?.key))) return failure('jira search cursor pagination repeated an issue before completion (truncated)', page_ledger)
      received.forEach(issue => seenKeys.add(issue?.key)); issues.push(...received); page_ledger.push({ page, status: 'terminal', returned: received.length, is_last: body.isLast })
      if (body.isLast) break
      const next = typeof body?.nextPageToken === 'string' ? body.nextPageToken.trim() : ''
      if (!next || seenTokens.has(next)) return failure('jira search cursor pagination has a missing or repeated nextPageToken before completion', page_ledger)
      seenTokens.add(next); token = next; page += 1
    } while (true)
    return { issues: issues.sort((left, right) => String(left?.key ?? '').localeCompare(String(right?.key ?? ''))), pagination: { complete: true, page_ledger }, failures: [] }
  } catch (error) {
    return failure(describeError(error))
  }
}
