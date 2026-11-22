// A priced session total for Claude sessions with no complete cost-state (SPEC-verify-areview-cost
// §4.8 "USD", D1; owner 2026-11-22: every skill). Pure. A Claude transcript writes its cost-state when
// the session ends, so a session that never ended reads NO_USAGE although its usage lines are there:
// its reading takes the priced total of its main and subagent lines (readRunCost's split, else
// sessionPricing.mjs): status 'priced', costSource 'priced', with the rate table's as_of. An unpriced
// model keeps tokens only (unknown is never 0). A reported total that covers only the last process
// of a resumed session (reportedPartial, partialReport.mjs) gives way to the priced total the same
// way, kept as reportedPartialUsd. A whole-session report and every other reading stay as read. A
// transcript refused by its reader (TRANSCRIPT_SYMLINK, TRANSCRIPT_TOO_LARGE) leaves the reading
// unpriced with that code as pricingSkipReason.

const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

const hasTokens = (tokens) => Boolean(tokens) && TOKEN_KEYS.every((k) => Number.isFinite(tokens[k])) && TOKEN_KEYS.some((k) => tokens[k] > 0)

const lacksCostState = (reading) => reading.status === 'not-covered' && reading.costSkipReason === 'NO_USAGE'
const partlyReported = (reading) => reading.status === 'reported' && reading.reportedPartial === true

// Whether a reading would take a priced total, so its transcript is worth pricing.
export const needsPricing = (reading) => reading.runtime === 'claude' && (lacksCostState(reading) || partlyReported(reading))

const priced = (reading, { tokens, usd }, rateAsOf) =>
  ({ ...reading, status: 'priced', costUsd: usd, costSource: 'priced', costSkipReason: null, tokens, rateAsOf: rateAsOf ?? null })

// A partial report with no priced figure stays as read: its flag already warns.
const repriced = (reading, total, rateAsOf) => {
  if (!Number.isFinite(total.usd)) return reading
  return { ...priced(reading, total, rateAsOf), reportedPartialUsd: reading.costUsd }
}

// summary: the session part of buildRunCost ({ transcriptFound, pricedTotal: { tokens, usd }, rateAsOf }).
export const pricedReading = (reading, summary) => {
  if (summary?.transcriptSkipReason && needsPricing(reading)) return { ...reading, pricingSkipReason: summary.transcriptSkipReason }
  if (summary?.transcriptFound !== true || !hasTokens(summary.pricedTotal?.tokens)) return reading
  if (partlyReported(reading)) return repriced(reading, summary.pricedTotal, summary.rateAsOf)
  if (!lacksCostState(reading)) return reading
  const { tokens, usd } = summary.pricedTotal
  if (!Number.isFinite(usd)) return { ...reading, status: 'tokens-only', costSkipReason: 'UNKNOWN_MODEL_COST', tokens }
  return priced(reading, summary.pricedTotal, summary.rateAsOf)
}
