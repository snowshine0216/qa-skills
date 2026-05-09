/**
 * Fetch the Jira issue summary string. Non-fatal: returns null on any error.
 *
 * Used by the qa-plan-orchestrator Phase 0 wiki-retrieval enrichment so the
 * retrieval query is topic-rich rather than just the Jira key.
 *
 * @param {string} issueKey  e.g. "BCDA-9155"
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchIssueSummary(issueKey, env) {
  if (!env?.baseUrl || !env?.email || !env?.apiToken) return null
  if (!issueKey || typeof issueKey !== 'string') return null

  const url = `${env.baseUrl.replace(/\/$/, '')}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    })
    if (!res.ok) return null
    const body = await res.json()
    const summary = body?.fields?.summary
    return typeof summary === 'string' && summary.length > 0 ? summary : null
  } catch {
    return null
  }
}
