const json = async (response) => {
  const text = await response.text()
  return { response, body: text ? JSON.parse(text) : null }
}

export const getJson = (path) => fetch(path).then(json)

export const postJson = (path, body) => fetch(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}).then(json)

const query = (params) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== '') search.set(key, value)
  })
  const encoded = search.toString()
  return encoded ? `?${encoded}` : ''
}

export const journalQuery = (filters = {}) => query({
  issue: filters.issue,
  eventType: filters.eventType,
  operator: filters.operator,
  timeFrom: filters.timeFrom,
  timeTo: filters.timeTo,
})

export const loadOperators = () => getJson('/api/operators')
export const loadTriage = (filters) => getJson(`/api/triage${query(filters)}`)
export const loadSummaries = () => getJson('/api/summaries')
export const loadSummary = (date) => getJson(`/api/summary${query({ date })}`)
export const loadJournal = (filters) => getJson(`/api/journal${journalQuery(filters)}`)

export const assignIssue = (issueKey, body) => postJson(`/api/issues/${encodeURIComponent(issueKey)}/assign`, body)
