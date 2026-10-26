const quoteKey = (key) => `"${key.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
  .replaceAll('\r', '\\r').replaceAll('\n', '\\n').replaceAll('\t', '\\t')}"`

const jiraSearchUrl = (jiraUrl, jql) => {
  try {
    const issue = new URL(jiraUrl)
    if (!['https:', 'http:'].includes(issue.protocol) || issue.username || issue.password) return null
    const search = new URL('/issues/', issue.origin)
    search.searchParams.set('jql', jql)
    return search.toString()
  } catch { return null }
}

export const buildJqlExport = (rows) => {
  const keys = [...new Set(rows.map((row) => row.issueKey))].toSorted()
  if (!keys.length) return { count: 0, jql: '', jiraUrl: null }
  const jql = `key in (${keys.map(quoteKey).join(', ')})`
  return { count: keys.length, jql, jiraUrl: jiraSearchUrl(rows[0].jiraUrl, jql) }
}
