const JIRA_KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/
const MAX_RESULTS = 200

const failure = (scope, reason) => ({ comments: [], pagination: { complete: false, page_ledger: [] }, failures: [{ scope, reason }] })
const missingCredentials = config => ['baseUrl', 'email', 'token'].filter(name => !config?.[name])
const describeError = error => error instanceof Error ? `${error.name}: ${error.message}` : `non-Error thrown: ${String(error)}`
const headersFor = config => ({ Authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString('base64')}`, Accept: 'application/json' })
const commentUrl = (config, key, startAt) => `${String(config.baseUrl).replace(/\/+$/, '')}/rest/api/3/issue/${encodeURIComponent(key)}/comment?maxResults=${MAX_RESULTS}&startAt=${startAt}`

/** I/O: an offset-complete comment stream for one Jira issue, or a failure. */
export async function fetchIssueComments({ issueKey, config, fetchImpl = fetch }) {
  const key = String(issueKey ?? '').trim().toUpperCase()
  const absent = missingCredentials(config)
  if (absent.length > 0) return failure('credentials', `jira credentials absent: ${absent.join(', ')}`)
  if (!JIRA_KEY.test(key)) return failure('comments', `not a Jira issue key: "${issueKey}"`)
  try {
    const comments = []; const ledger = []; const seenIds = new Set(); let startAt = 0; let total = null; let page = 1
    do {
      const response = await fetchImpl(commentUrl(config, key, startAt), { headers: headersFor(config) })
      if (!response?.ok) return failure('comments', `jira comments returned HTTP ${response?.status ?? 'unknown'} for ${key}`)
      const body = await response.json(); const received = Array.isArray(body?.comments) ? body.comments : []
      const declaredTotal = Number(body?.total); const declaredStart = Number(body?.startAt)
      if (!Number.isFinite(declaredTotal) || declaredTotal < 0 || !Number.isFinite(declaredStart) || declaredStart !== startAt) return failure('comments', `jira comments offset response lacks a valid total/startAt for ${key}`)
      if (total !== null && declaredTotal !== total) return failure('comments', `jira comments total changed during pagination for ${key}`)
      total = declaredTotal
      if (received.length === 0 && startAt < total) return failure('comments', `jira comments returned an absent page before total for ${key}`)
      const pageIds = received.map(comment => String(comment?.id ?? ''))
      if (pageIds.some(id => !id) || new Set(pageIds).size !== pageIds.length || pageIds.some(id => seenIds.has(id))) return failure('comments', `jira comments pagination repeated or omitted an id for ${key}`)
      if (startAt + received.length > total) return failure('comments', `jira comments returned more rows than total for ${key}`)
      received.forEach(comment => seenIds.add(String(comment.id))); comments.push(...received); ledger.push({ page, status: 'terminal', start_at: startAt, returned: received.length, total })
      if (startAt + received.length >= total) break
      if (received.length === 0) return failure('comments', `jira comments pagination did not advance for ${key}`)
      startAt += received.length; page += 1
    } while (true)
    return { comments: comments.sort((left, right) => `${left?.created ?? ''}:${left?.id ?? ''}`.localeCompare(`${right?.created ?? ''}:${right?.id ?? ''}`)), pagination: { complete: true, page_ledger: ledger }, failures: [] }
  } catch (error) {
    return failure('comments', describeError(error))
  }
}
