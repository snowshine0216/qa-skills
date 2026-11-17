// A Grok bot's usage receipt (`grok usage <session-id>` stdout, saved unchanged) → one usage
// reading in the shared shape (SPEC-stage-2-receipts §4.2, §4.4). Pure. Field rules come from
// stage-2-notes-grok-usage.md (checked on grok 1.0.25): only the top-level `session` object is
// read; `turns` and `modelUsage` are ignored, so no turn text can reach the reading.
//
// USD = costUsdTicks / 1e10, reported as-is. Token categories are disjoint, so their sum is the
// session's tokens: cacheRead = cachedReadTokens, input = inputTokens − cachedReadTokens (cached
// reads sit inside inputTokens), output = outputTokens (reasoning sits inside), cacheCreation =
// cacheCreationTokens. A missing or renamed field leaves its category null, never 0.
// Whether cacheCreationTokens sits inside inputTokens is unverified (0 in every live session the
// notes saw). If the four parts miss totalTokens, `warnings` gets TOKENS_TOTAL_MISMATCH; if they
// match only without cacheCreation, it also gets CACHE_CREATION_INSIDE_INPUT, the finding that
// would mean input should exclude it too. The mapping itself does not guess. A primaryModelId that
// is not a plain model id counts as missing (no cost) and adds MODEL_ID_INVALID.
import { MODEL_ID_INVALID, isModelId } from './values.mjs'

const TICKS_PER_USD = 1e10

const isCount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
const countOrNull = (v) => (isCount(v) ? v : null)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const notCovered = (costSkipReason, records) => ({
  status: 'not-covered', costUsd: null, costSource: null, costSkipReason, tokens: null, models: [], primaryModel: null, records, warnings: [],
})

// → { session } | { reason } for the receipt text.
const sessionOf = (json) => {
  if (typeof json !== 'string' || /No usage recorded/i.test(json)) return { reason: 'NO_USAGE' }
  try {
    const value = JSON.parse(json)
    if (isObject(value) && isObject(value.session)) return { session: value.session }
    return { reason: isObject(value) && value.error !== undefined ? 'NO_USAGE' : 'RECEIPT_UNPARSEABLE' }
  } catch {
    return { reason: 'RECEIPT_UNPARSEABLE' }
  }
}

const tokensOf = (session) => {
  const inputTotal = countOrNull(session.inputTokens)
  const cacheRead = countOrNull(session.cachedReadTokens)
  return {
    input: inputTotal !== null && cacheRead !== null && inputTotal >= cacheRead ? inputTotal - cacheRead : null,
    output: countOrNull(session.outputTokens),
    cacheRead,
    cacheCreation: countOrNull(session.cacheCreationTokens),
  }
}

const tokenWarnings = (tokens, total) => {
  const parts = Object.values(tokens)
  if (!isCount(total) || !parts.every(isCount)) return []
  const sum = parts.reduce((a, b) => a + b, 0)
  if (sum === total) return []
  return tokens.cacheCreation > 0 && sum - tokens.cacheCreation === total ? ['TOKENS_TOTAL_MISMATCH', 'CACHE_CREATION_INSIDE_INPUT'] : ['TOKENS_TOTAL_MISMATCH']
}

const primaryOf = (session) => (isModelId(session.primaryModelId) ? session.primaryModelId : null)
const hasInvalidModel = (session) => session.primaryModelId !== undefined && session.primaryModelId !== null && session.primaryModelId !== '' && !isModelId(session.primaryModelId)
const warningsOf = (tokens, session) => [...tokenWarnings(tokens, session.totalTokens), ...(hasInvalidModel(session) ? [MODEL_ID_INVALID] : [])]

// The first rule that stops a reported cost, else null.
const costSkipOf = (session, primaryModel) => {
  if (primaryModel === null) return 'NO_PRIMARY_MODEL'
  if (session.costIsPartial === true) return 'COST_PARTIAL'
  return isCount(session.costUsdTicks) ? null : 'COST_FIELD_MISSING'
}

const verdictOf = (session) => {
  if (session.usageIsIncomplete === true) return notCovered('USAGE_INCOMPLETE', 1)
  const tokens = tokensOf(session)
  if (Object.values(tokens).every((v) => v === null)) return notCovered('NO_USAGE', 1)
  const primaryModel = primaryOf(session)
  const usage = { tokens, models: primaryModel ? [{ id: primaryModel, costUsd: null, outputTokens: null }] : [], primaryModel, records: 1, warnings: warningsOf(tokens, session) }
  const skip = costSkipOf(session, primaryModel)
  if (skip) return { status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: skip, ...usage }
  return { status: 'reported', costUsd: session.costUsdTicks / TICKS_PER_USD, costSource: 'reported', costSkipReason: null, ...usage }
}

// json: the receipt's text; error: the text of a `.error.txt` receipt (grok usage failed).
// Active time = session.apiDurationMs when the receipt has it (to verify on a live receipt,
// SPEC-by-function §4); otherwise TIME_NOT_REPORTED, never estimated.
const timeOf = (session, verdict) => {
  if (verdict.status === 'not-covered') return { activeMs: null, timeSkipReason: verdict.costSkipReason }
  return isCount(session.apiDurationMs) ? { activeMs: session.apiDurationMs, timeSkipReason: null } : { activeMs: null, timeSkipReason: 'TIME_NOT_REPORTED' }
}

export const readGrokUsage = ({ sessionId, json, error, readAt }) => {
  const found = error !== undefined ? { reason: 'NO_USAGE' } : sessionOf(json)
  const verdict = found.session ? verdictOf(found.session) : notCovered(found.reason, 0)
  return { runtime: 'grok', sessionId, ...verdict, ...timeOf(found.session ?? {}, verdict), skipped: found.reason === 'RECEIPT_UNPARSEABLE' ? 1 : 0, readAt }
}
