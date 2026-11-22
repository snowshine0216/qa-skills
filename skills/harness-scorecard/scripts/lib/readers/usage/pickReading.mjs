// Cached reading vs fresh reading → the reading to keep (SPEC-stage-2-receipts §4.2, cache rules). Pure.
//
// Grok receipts never change once written, and the caller passes the newest receipt's reading,
// so a fresh Grok reading wins outright, whatever its status: an incomplete newest receipt makes
// the session not covered, a partial one keeps tokens but not cost (Stage 2 notes, re-read rules).
//
// Claude and Codex logs only grow. A fresh reading wins at an equal or better status and never at a
// worse one. A total that went down means the log was rewritten or truncated: both reported with a
// lower fresh cost → COST_NOT_MONOTONIC, unless the fresh one is a partial report from a later process
// (a resumed session, partialReport.mjs); Codex tokens-only with a lower fresh token total →
// TOKENS_NOT_MONOTONIC. Those two verdicts are the only permanent ones, with one exception: a Claude
// COST_NOT_MONOTONIC judged before the later-process rule existed yields to a fresh partial report
// (its transcript still exists and shows the drop was a later process start), which is then priced.

const STATUS_RANK = Object.freeze({ 'not-covered': 0, 'tokens-only': 1, reported: 2 })
const VERDICT_RANK = 3
const VERDICTS = new Set(['COST_NOT_MONOTONIC', 'TOKENS_NOT_MONOTONIC'])
const TOKEN_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation'])

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isVerdict = (reading) => VERDICTS.has(reading.costSkipReason)
const rankOf = (reading) => (isVerdict(reading) ? VERDICT_RANK : STATUS_RANK[reading.status] ?? -1)

// The sum of the four disjoint categories, or null while any part is missing.
const tokenTotal = (tokens) => {
  const parts = TOKEN_KEYS.map((key) => tokens?.[key])
  return parts.every(isNum) ? parts.reduce((a, b) => a + b, 0) : null
}

const isLowerTokenTotal = (cached, fresh) => {
  const before = tokenTotal(cached.tokens)
  const after = tokenTotal(fresh.tokens)
  return before !== null && after !== null && after < before
}

// A fresh partial report whose process began after the cached report's process: a new process, not a drop.
const isLaterProcess = (cached, fresh) => fresh.reportedPartial === true
  && (cached.reportedPartial !== true || Date.parse(fresh.reportedFrom) > Date.parse(cached.reportedFrom))

const isCostDrop = (cached, fresh) => cached.status === 'reported' && fresh.status === 'reported'
  && fresh.costUsd < cached.costUsd && !isLaterProcess(cached, fresh)

// The decrease verdict a fresh reading earns against the cache, or null.
const decreaseOf = (cached, fresh) => {
  if (isCostDrop(cached, fresh)) return 'COST_NOT_MONOTONIC'
  const codexTokens = fresh.runtime === 'codex' && cached.status === 'tokens-only' && fresh.status === 'tokens-only'
  return codexTokens && isLowerTokenTotal(cached, fresh) ? 'TOKENS_NOT_MONOTONIC' : null
}

// The fresh reading turned into a not-covered verdict: no cost, no tokens, no models.
const verdictReading = (fresh, costSkipReason) => ({
  ...fresh, status: 'not-covered', costUsd: null, costSource: null, costSkipReason, tokens: null, models: [], primaryModel: null, warnings: [],
  activeMs: null, timeSkipReason: costSkipReason,
})

const isLaterProcessReread = (cached, fresh) => fresh.runtime === 'claude' && cached.costSkipReason === 'COST_NOT_MONOTONIC' && fresh.reportedPartial === true

// A cached priced reading (cache.mjs settlePriced) yields to any fresh one: its log exists, so it is priced again.
const pickAppendOnly = (cached, fresh) => {
  if (isVerdict(cached)) return isLaterProcessReread(cached, fresh) ? fresh : cached
  if (cached.status === 'priced') return fresh
  const decrease = isVerdict(fresh) ? null : decreaseOf(cached, fresh)
  if (decrease) return verdictReading(fresh, decrease)
  return rankOf(fresh) >= rankOf(cached) ? fresh : cached
}

export const pickReading = (cached, fresh) => {
  if (!fresh) return cached ?? null
  if (!cached) return fresh
  return fresh.runtime === 'grok' ? fresh : pickAppendOnly(cached, fresh)
}
