// One scheduled session's `claude -p --output-format json` result → a usage reading (SPEC-verify-areview-cost
// §4.4). Pure. A `claude -p` session is one process, so its total_cost_usd is the whole session,
// subagents included. Only numbers, model ids and the session id leave: the result text is never read.
// Active (AI) time is duration_api_ms; wall time is duration_ms.
import { MODEL_ID_INVALID, isModelId, isSafeSessionId } from '../usage/values.mjs'

export const SESSION_JSON_SOURCE = 'reported-session-json'

const TOKEN_FIELDS = Object.freeze({ input: 'inputTokens', output: 'outputTokens', cacheRead: 'cacheReadInputTokens', cacheCreation: 'cacheCreationInputTokens' })
const USAGE_FIELDS = Object.freeze({ input: 'input_tokens', output: 'output_tokens', cacheRead: 'cache_read_input_tokens', cacheCreation: 'cache_creation_input_tokens' })

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const numOrNull = (v) => (isNum(v) && v >= 0 ? v : null)

const tokensOf = (fields, read) => {
  const values = Object.entries(fields).map(([key, field]) => [key, read(field)])
  return values.every(([, v]) => isNum(v)) ? Object.fromEntries(values) : null
}

const sumOver = (entries) => (field) => entries.reduce((sum, [, u]) => (isNum(sum) && isNum(u?.[field]) ? sum + u[field] : null), 0)

// One model's tokens (four keys) or null.
export const modelTokens = (usage) => tokensOf(TOKEN_FIELDS, (field) => usage?.[field])

const modelEntries = (value) => (isPlainObject(value.modelUsage) ? Object.entries(value.modelUsage) : [])

// modelUsage sums over every model (subagents' models included); else the top-level usage.
const sessionTokens = (value, entries) => {
  if (entries.length > 0) return tokensOf(TOKEN_FIELDS, sumOver(entries))
  return isPlainObject(value.usage) ? tokensOf(USAGE_FIELDS, (field) => value.usage[field]) : null
}

const byCost = (a, b) => (b.costUsd ?? -Infinity) - (a.costUsd ?? -Infinity) || String(a.id).localeCompare(String(b.id))

const modelsOf = (entries) => entries
  .map(([id, u]) => ({ id: isModelId(id) ? id : null, costUsd: isNum(u?.costUSD) ? u.costUSD : null, outputTokens: isNum(u?.outputTokens) ? u.outputTokens : null }))
  .sort(byCost)

const costOf = (total) => (isNum(total)
  ? { status: 'reported', costUsd: total, costSource: SESSION_JSON_SOURCE, costSkipReason: null }
  : { status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_REPORTED' })

const timeOf = (apiMs) => (numOrNull(apiMs) === null ? { activeMs: null, timeSkipReason: 'TIME_FIELD_MISSING' } : { activeMs: apiMs, timeSkipReason: null })

// value: the parsed session JSON → { reading, wallMs, isError, byModel } or { problem }.
export const readingOfSessionJson = (value) => {
  if (!isPlainObject(value)) return { problem: 'NOT_SESSION_RESULT' }
  if (!isSafeSessionId(value.session_id)) return { problem: 'SESSION_ID' }
  const entries = modelEntries(value)
  const models = modelsOf(entries)
  const reading = {
    runtime: 'claude', sessionId: value.session_id, ...costOf(value.total_cost_usd),
    tokens: sessionTokens(value, entries), models, primaryModel: models[0]?.id ?? null,
    warnings: entries.every(([id]) => isModelId(id)) ? [] : [MODEL_ID_INVALID], ...timeOf(value.duration_api_ms), records: null, skipped: null,
  }
  const byModel = Object.fromEntries(entries.filter(([id]) => isModelId(id)).map(([id, u]) => [id, { tokens: modelTokens(u), usd: isNum(u?.costUSD) ? u.costUSD : null }]))
  return { reading, wallMs: numOrNull(value.duration_ms), isError: value.is_error === true, byModel }
}
