// A priced session total for run-cost sessions with no cost-state (SPEC-verify-areview-cost §4.8
// "USD", D1). Pure. A Claude transcript writes its cost-state when the session ends, so a session that
// never ended reads NO_USAGE although its usage lines are there. When such a session is stamped by
// a run-cost skill (readRunCost read it), its session-usage reading takes the priced total of the
// same main and subagent lines: status 'priced', costSource 'priced', with the rate table's as_of.
// An unpriced model keeps tokens only (unknown is never 0). Every other reading is returned as is.

const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

const hasTokens = (tokens) => Boolean(tokens) && TOKEN_KEYS.every((k) => Number.isFinite(tokens[k])) && TOKEN_KEYS.some((k) => tokens[k] > 0)

const lacksCostState = (reading) => reading.status === 'not-covered' && reading.costSkipReason === 'NO_USAGE'

// summary: the session part of buildRunCost ({ transcriptFound, pricedTotal: { tokens, usd }, rateAsOf }).
export const pricedReading = (reading, summary) => {
  if (!lacksCostState(reading) || summary?.transcriptFound !== true) return reading
  const { tokens, usd } = summary.pricedTotal ?? {}
  if (!hasTokens(tokens)) return reading
  if (!Number.isFinite(usd)) return { ...reading, status: 'tokens-only', costSkipReason: 'UNKNOWN_MODEL_COST', tokens }
  return { ...reading, status: 'priced', costUsd: usd, costSource: 'priced', costSkipReason: null, tokens, rateAsOf: summary.rateAsOf ?? null }
}
