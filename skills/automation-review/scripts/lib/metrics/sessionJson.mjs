// One scheduled session's `claude -p --output-format json` result → its cost (SPEC-areview-scheduled). Pure.
// The field rules are the scorecard reader's (harness-scorecard readers/areview/sessionLogReading.mjs), moved here:
//   - a `claude -p` session is one process, so total_cost_usd is the whole session, subagents included;
//     a missing or non-numeric total is unknown (usd null, costSource 'unavailable'), never 0;
//   - wall time is duration_ms, AI time duration_api_ms (a missing or negative value is null);
//   - tokens sum modelUsage over every model (all four fields of every model, else null); with no modelUsage the
//     top-level usage; the model is the costliest valid model id (ties by id), null when none;
//   - isError is true only for is_error === true.
// Only numbers, model ids and the session id leave: the result text is never read.
import { isModelId } from '../../../../../lib/run-trace/usage/modelId.mjs'

const SAFE_SESSION_ID = /^[A-Za-z0-9._-]{1,128}$/
const TOKEN_FIELDS = Object.freeze({ input: 'inputTokens', output: 'outputTokens', cacheRead: 'cacheReadInputTokens', cacheCreation: 'cacheCreationInputTokens' })
const USAGE_FIELDS = Object.freeze({ input: 'input_tokens', output: 'output_tokens', cacheRead: 'cache_read_input_tokens', cacheCreation: 'cache_creation_input_tokens' })

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const secondsOf = (ms) => (isNum(ms) && ms >= 0 ? ms / 1000 : null)

const tokensOf = (fields, read) => {
  const values = Object.entries(fields).map(([key, field]) => [key, read(field)])
  return values.every(([, v]) => isNum(v)) ? Object.fromEntries(values) : null
}

const sumOver = (entries) => (field) => entries.reduce((sum, [, u]) => (isNum(sum) && isNum(u?.[field]) ? sum + u[field] : null), 0)

const sessionTokens = (value, entries) => {
  if (entries.length > 0) return tokensOf(TOKEN_FIELDS, sumOver(entries))
  return isPlainObject(value.usage) ? tokensOf(USAGE_FIELDS, (field) => value.usage[field]) : null
}

const byCost = (a, b) => (b.costUsd ?? -Infinity) - (a.costUsd ?? -Infinity) || String(a.id).localeCompare(String(b.id))

const primaryModel = (entries) => entries
  .map(([id, u]) => ({ id: isModelId(id) ? id : null, costUsd: isNum(u?.costUSD) ? u.costUSD : null }))
  .sort(byCost)[0]?.id ?? null

/**
 * @param {unknown} value the parsed session JSON
 * @returns {{ sessionId, usd: number|null, costSource: 'reported'|'unavailable', wallSeconds, aiSeconds, model, tokens, isError }
 *   | { problem: 'NOT_SESSION_RESULT' | 'SESSION_ID' }}
 */
export const sessionJsonCost = (value) => {
  if (!isPlainObject(value)) return { problem: 'NOT_SESSION_RESULT' }
  if (typeof value.session_id !== 'string' || !SAFE_SESSION_ID.test(value.session_id)) return { problem: 'SESSION_ID' }
  const entries = isPlainObject(value.modelUsage) ? Object.entries(value.modelUsage) : []
  const usd = isNum(value.total_cost_usd) ? value.total_cost_usd : null
  return {
    sessionId: value.session_id, usd, costSource: usd === null ? 'unavailable' : 'reported',
    wallSeconds: secondsOf(value.duration_ms), aiSeconds: secondsOf(value.duration_api_ms),
    model: primaryModel(entries), tokens: sessionTokens(value, entries), isError: value.is_error === true,
  }
}
