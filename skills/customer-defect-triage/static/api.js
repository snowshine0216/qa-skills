export function parseJsonText(text) {
  if (text == null || !String(text).trim()) return { ok: false, body: null }
  try {
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false, body: null }
  }
}

const json = async (response) => {
  const parsed = parseJsonText(await response.text())
  return { response, body: parsed.body, parseOk: parsed.ok }
}

export const getJson = (path) => fetch(path).then(json)

export const postJson = async (path, body) => {
  try {
    return await json(await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }))
  } catch {
    return { response: null, body: null, parseOk: false, transport: true }
  }
}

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
export const loadSummary = (date, quarter) => getJson(`/api/summary${query({ date, quarter })}`)
export const loadJournal = (filters) => getJson(`/api/journal${journalQuery(filters)}`)

export const assignIssue = (issueKey, body) => postJson(`/api/issues/${encodeURIComponent(issueKey)}/assign`, body)
