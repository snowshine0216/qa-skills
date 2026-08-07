const REQUEST_KEYS = Object.freeze(['request_id', 'query', 'limit', 'rank', 'result_id', 'result_digest', 'reviewer', 'note'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DIGEST = /^sha256:[a-f0-9]{64}$/
const limitation = 'Selected-result snapshot was not recorded for this legacy feedback'
const isObject = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
const text = (value, label, max) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} must be 1–${max} trimmed characters`)
  return value.trim()
}
const identity = value => typeof value === 'string' && value.trim() ? value.trim() : null
const validMatch = value => isObject(value) && typeof value.field === 'string'
  && Array.isArray(value.tokens) && value.tokens.every(token => typeof token === 'string')
const validSnapshot = value => isObject(value) && Number.isInteger(value.rank) && value.rank > 0
  && Number.isFinite(value.score) && identity(value.artifact_id) && DIGEST.test(value.artifact_digest ?? '')
  && ['title', 'path', 'category', 'excerpt'].every(key => typeof value[key] === 'string')
  && Array.isArray(value.matches) && value.matches.every(validMatch)

export const recursiveStableStringify = value => Array.isArray(value)
  ? `[${value.map(recursiveStableStringify).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${recursiveStableStringify(value[key])}`).join(',')}}`
    : JSON.stringify(value)

export function canonicalRetrievalFeedbackRequest(input) {
  if (!isObject(input) || Object.keys(input).length !== REQUEST_KEYS.length || Object.keys(input).some(key => !REQUEST_KEYS.includes(key))) throw new Error('Retrieval feedback requires exact request keys')
  if (!UUID.test(input.request_id ?? '')) throw new Error('Retrieval feedback request_id must be a UUID')
  if (![3, 5, 10, 20].includes(input.limit)) throw new Error('Retrieval feedback limit must be one of 3, 5, 10, or 20')
  if (!Number.isInteger(input.rank) || input.rank < 1 || input.rank > input.limit) throw new Error('Retrieval feedback rank must be within limit')
  if (!DIGEST.test(input.result_digest ?? '')) throw new Error('Retrieval feedback requires a full SHA-256 result digest')
  return Object.freeze({
    request_id: input.request_id.toLowerCase(), query: text(input.query, 'Retrieval feedback query', 2000), limit: input.limit, rank: input.rank,
    result_id: text(input.result_id, 'Retrieval feedback result_id', 2000), result_digest: input.result_digest,
    reviewer: text(input.reviewer, 'Retrieval feedback reviewer', 128), note: text(input.note, 'Retrieval feedback note', 4000),
  })
}

export function selectedResultSnapshot(result, rank) {
  if (!isObject(result) || !identity(result.artifact_id) || !DIGEST.test(result.digest ?? '')) throw new Error('Retrieved result is invalid')
  return Object.freeze({
    rank, score: result.score, artifact_id: result.artifact_id, artifact_digest: result.digest,
    title: String(result.title ?? ''), path: String(result.path ?? ''), category: String(result.category ?? ''),
    excerpt: String(result.content ?? result.excerpt ?? '').slice(0, 240),
    matches: Object.freeze((result.matches ?? []).map(match => Object.freeze({ field: String(match.field ?? ''), tokens: Object.freeze([...(match.tokens ?? [])].map(String)) }))),
  })
}

const normalizeV2 = event => event.action === 'feedback' && validSnapshot(event.selected_result) && identity(event.event_id) && UUID.test(event.request_id ?? '')
  && identity(event.created_at) && identity(event.query) && identity(event.reviewer) && identity(event.note)
  ? Object.freeze({ schema_version: 2, event_id: event.event_id, request_id: event.request_id, created_at: event.created_at, query: event.query, reviewer: event.reviewer, note: event.note, selected_result: event.selected_result, legacy: false, limitation: null }) : null
const normalizeLegacy = event => {
  const artifactId = identity(event.result_id) ?? identity(event.artifact_id)
  return identity(event.event_id) && identity(event.created_at) && identity(event.query) && identity(event.reviewer) && identity(event.note) && artifactId && DIGEST.test(event.artifact_digest ?? '')
    ? Object.freeze({ schema_version: 1, event_id: event.event_id, request_id: null, created_at: event.created_at, query: event.query, reviewer: event.reviewer, note: event.note, selected_result: null, legacy: true, limitation }) : null
}

const isRetrievalEvent = event => event?.schema_version === 2
  ? typeof event.query === 'string' || event.selected_result !== undefined || typeof event.result_id === 'string'
  : typeof event?.query === 'string' || typeof event?.result_id === 'string'

export function normalizeRetrievalFeedback(events) {
  const reduced = events.reduce((state, event, index) => {
    if (!isRetrievalEvent(event)) return state
    const entry = event?.schema_version === 2 ? normalizeV2(event) : normalizeLegacy(event)
    return entry ? { ...state, entries: [...state.entries, entry] } : {
      ...state,
      diagnostics: [...state.diagnostics, Object.freeze({ source_id: String(index), event_id: identity(event?.event_id), code: 'INVALID_RETRIEVAL_FEEDBACK', message: 'Retrieval feedback record is invalid' })],
    }
  }, { entries: [], diagnostics: [] })
  return Object.freeze({
    entries: Object.freeze(reduced.entries.toSorted((left, right) => right.created_at.localeCompare(left.created_at) || right.event_id.localeCompare(left.event_id))),
    diagnostics: Object.freeze(reduced.diagnostics),
  })
}
