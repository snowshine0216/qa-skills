import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'

// D4 (owner, 2026-11-04): an owner-answer ledger whose index was never created is an empty answer set
// ("0 owner answers recorded") with a setup action, not a permanent partial. The sealed capture keeps the raw
// missing-index fact; only its interpretation lives here. A missing entry named by an existing index stays a gap.
export const ANSWER_FAMILIES = ['ai-label-confirmations', 'ai-close-confirmations']
export const LEDGER_SETUP_ACTION = 'No owner answers are recorded yet. Run `qa-progress confirm-batch`, then answer ' +
  'its items with `qa-progress confirm`; the first answer creates this ledger.'
const INDEX_PREFIX = 'qp-index-'

const missingIndexFamily = gap => gap?.code === 'ATTRIBUTION_HISTORY_MISSING' && typeof gap.key === 'string' &&
  gap.key.startsWith(INDEX_PREFIX) && ANSWER_FAMILIES.includes(gap.key.slice(INDEX_PREFIX.length))
  ? gap.key.slice(INDEX_PREFIX.length) : null

const emptyLedger = family => ({ family, state: 'not-created', answers: 0, action: LEDGER_SETUP_ACTION })

// Pure: gaps without never-created indexes, plus the empty ledgers they stand for.
export function splitLedgerGaps(gaps = []) {
  const families = gaps.map(missingIndexFamily)
  return { gaps: gaps.filter((_, index) => families[index] == null),
    ledgers: [...new Set(families.filter(Boolean))].map(emptyLedger) }
}

// Pure: retained attribution evidence read under D4; idempotent, so new and pre-D4 captures read the same.
export function withEmptyLedgers(entry) {
  const { gaps, ledgers } = splitLedgerGaps(entry.gaps)
  if (!ledgers.length) return { ...entry, ledgers: entry.ledgers ?? [] }
  const merged = [...new Map([...(entry.ledgers ?? []), ...ledgers].map(ledger => [ledger.family, ledger])).values()]
  return { ...entry, gaps, ledgers: merged, status: entry.status === 'partial' && !gaps.length ? 'complete' : entry.status }
}

// Pure: the ledger states of the newest captures only, so a later created ledger supersedes an earlier empty one.
export function currentLedgers(entries) {
  const times = entries.map(entry => authoritativeInstant(entry.observedAt)).filter(time => time != null)
  const latest = times.length ? Math.max(...times) : null
  const current = entries.filter(entry => authoritativeInstant(entry.observedAt) === latest)
  return [...new Map(current.flatMap(entry => entry.ledgers ?? []).map(ledger => [ledger.family, ledger])).values()]
    .sort((left, right) => left.family.localeCompare(right.family))
}
