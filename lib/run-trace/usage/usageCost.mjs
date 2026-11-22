// Token sums and USD for usage entries from assistantUsage.mjs — PURE.
//
// Unknown is never 0: a model with no rate row gets usd null, and any null model
// nulls the row's usd while its tokens still count.
import { cacheWrite1hRate, rateRowFor } from '../metrics/rateAuthority.mjs'

// Family fallback is limited to pre-5 Claude ids (claude-<family>-4-x, claude-3-5-sonnet and
// older), so `mystery-opus` stays unpriced and so does a newer id without its own row: the old
// family rows (e.g. opus 15/75, no 1-hour column) would misprice it several times over.
const CLAUDE_FAMILY = /^claude-(?:.*-)?(opus|sonnet|haiku)(?:-|$)/
const MAJOR_VERSION = /^claude-(?:[a-z]+-)*?(\d{1,2})(?:-|$)/
const FALLBACK_BELOW = 5

const familyOf = (model) => {
  if (typeof model !== 'string') return null
  const major = Number(MAJOR_VERSION.exec(model)?.[1])
  return major < FALLBACK_BELOW ? CLAUDE_FAMILY.exec(model)?.[1] ?? null : null
}
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

export const zeroTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
export const addTokens = (a, b) => Object.fromEntries(TOKEN_KEYS.map((k) => [k, a[k] + b[k]]))

function rateFor(model, rates) {
  const exact = rateRowFor(model, rates)
  if (exact) return exact
  const family = familyOf(model)
  return family ? rateRowFor(family, rates) : null
}

// An entry without the TTL split (cacheCreation5m/1h) counts every cache write as 5-minute.
function cacheWrites(entry) {
  const oneHour = Number.isFinite(entry.cacheCreation1h) ? entry.cacheCreation1h : 0
  const fiveMin = Number.isFinite(entry.cacheCreation5m) ? entry.cacheCreation5m : entry.cacheCreation - oneHour
  return { fiveMin, oneHour }
}

function entryUsd(entry, rate) {
  const { fiveMin, oneHour } = cacheWrites(entry)
  const sum = entry.input * rate.input + entry.output * rate.output + entry.cacheRead * rate.cache_read
    + fiveMin * rate.cache_creation + oneHour * cacheWrite1hRate(rate)
  return sum / 1_000_000
}

// Priced per entry so the 5m/1h split need not survive the four-key token sums.
function usdOf(entries, rate) {
  if (!rate) return null
  return entries.reduce((sum, e) => sum + entryUsd(e, rate), 0)
}

const groupByModel = (entries) => Object.groupBy(entries, (e) => e.model)

// entries -> { tokens, byModel: { [model]: { tokens, usd } }, usd }
export function costRow(entries, rates) {
  const byModel = Object.fromEntries(Object.entries(groupByModel(entries)).map(([model, list]) => (
    [model, { tokens: list.reduce(addTokens, zeroTokens()), usd: usdOf(list, rateFor(model, rates)) }]
  )))
  const models = Object.values(byModel)
  const tokens = models.reduce((sum, m) => addTokens(sum, m.tokens), zeroTokens())
  const usd = models.some((m) => m.usd === null) ? null : models.reduce((sum, m) => sum + m.usd, 0)
  return { tokens, byModel, usd }
}
