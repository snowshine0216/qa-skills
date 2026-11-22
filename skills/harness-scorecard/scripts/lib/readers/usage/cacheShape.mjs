// A cached usage reading as loaded from disk → the allowlisted reading, or null (SPEC-stage-2-receipts
// §4.2, "Only plain values are stored"). Pure. The cache file is outside the scorecard's control, so
// only the reading fields the readers write survive, each holding a number, a model id, the session id
// or a fixed code. Anything else, or a reading filed under another runtime or session, is dropped:
// the caller treats it as no cache. A priced reading (pricedSession.mjs) is cached too, with its
// rate date and the partial report it replaced, so a deleted transcript never changes past Spend.
import { isIsoUtc, isModelId } from './values.mjs'

const STATUSES = new Set(['reported', 'tokens-only', 'not-covered', 'priced'])
const DAY = /^\d{4}-\d{2}-\d{2}$/
const CODE = /^[A-Z][A-Z0-9_]{0,63}$/
const TOKEN_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation'])

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isNumOrNull = (v) => v === null || (typeof v === 'number' && Number.isFinite(v))
const isCodeOrNull = (v) => v === null || (typeof v === 'string' && CODE.test(v))
const isModelOrNull = (v) => v === null || isModelId(v)

const isTokens = (t) => t === null || (isPlainObject(t) && TOKEN_KEYS.every((key) => isNumOrNull(t[key])))
const isModel = (m) => isPlainObject(m) && isModelOrNull(m.id) && isNumOrNull(m.costUsd) && isNumOrNull(m.outputTokens)
const isWarnings = (w) => w === undefined || (Array.isArray(w) && w.every((code) => typeof code === 'string' && CODE.test(code)))

// partialReport.mjs: absent, or true with two ISO times.
const isPartial = (r) => r.reportedPartial === undefined || (r.reportedPartial === true && isIsoUtc(r.reportedFrom) && isIsoUtc(r.firstUsageAt))
const partialOf = (r) => (r.reportedPartial === true ? { reportedPartial: true, reportedFrom: r.reportedFrom, firstUsageAt: r.firstUsageAt } : {})

// costSource 'priced' only on a priced reading, and nothing else on one.
const isSource = (r) => (r.status === 'priced' ? r.costSource === 'priced' : r.costSource === null || r.costSource === 'reported')
// pricedSession.mjs: a priced reading's rate date (or null) and, when it replaced a partial report, that USD.
const isPricedExtra = (r) => (r.rateAsOf === undefined || r.rateAsOf === null || (typeof r.rateAsOf === 'string' && DAY.test(r.rateAsOf)))
  && (r.reportedPartialUsd === undefined || isNumOrNull(r.reportedPartialUsd))
const pricedOf = (r) => (r.status !== 'priced' ? {} : {
  rateAsOf: r.rateAsOf ?? null, ...(r.reportedPartialUsd === undefined ? {} : { reportedPartialUsd: r.reportedPartialUsd }),
})

const CHECKS = Object.freeze([
  (r) => STATUSES.has(r.status),
  (r) => isNumOrNull(r.costUsd) && isSource(r) && isCodeOrNull(r.costSkipReason),
  (r) => isTokens(r.tokens) && Array.isArray(r.models) && r.models.every(isModel) && isModelOrNull(r.primaryModel),
  (r) => isNumOrNull(r.records) && isNumOrNull(r.skipped) && isWarnings(r.warnings) && typeof r.readAt === 'string',
  (r) => (r.activeMs === undefined || isNumOrNull(r.activeMs)) && (r.timeSkipReason === undefined || isCodeOrNull(r.timeSkipReason)),
  isPartial,
  isPricedExtra,
])

// A reading cached before active time was kept (SPEC-by-function §4) has no time, never a guess.
const timeOf = (value) => (value.activeMs === undefined
  ? { activeMs: null, timeSkipReason: 'TIME_NOT_CACHED' }
  : { activeMs: value.activeMs, timeSkipReason: value.timeSkipReason ?? null })

const pickTokens = (t) => (t === null ? null : Object.fromEntries(TOKEN_KEYS.map((key) => [key, t[key]])))
const pickModel = ({ id, costUsd, outputTokens }) => ({ id, costUsd, outputTokens })

export const cachedReading = (value, { runtime, sessionId }) => {
  if (!isPlainObject(value) || value.runtime !== runtime || value.sessionId !== sessionId) return null
  if (!CHECKS.every((check) => check(value))) return null
  return {
    runtime, sessionId, status: value.status, costUsd: value.costUsd, costSource: value.costSource, costSkipReason: value.costSkipReason,
    tokens: pickTokens(value.tokens), models: value.models.map(pickModel), primaryModel: value.primaryModel,
    records: value.records, skipped: value.skipped, warnings: value.warnings ?? [], ...timeOf(value), readAt: value.readAt,
    ...partialOf(value), ...pricedOf(value),
  }
}
