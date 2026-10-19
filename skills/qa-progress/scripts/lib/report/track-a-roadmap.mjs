import { countedUsage } from '../metrics/resources.mjs'

// Roadmap Track A metrics for one start cohort (spec R-T11-03; ADR-0039 §3 as amended
// on 2026-10-19 by C1 and rulings R2). The fix task is the unit. Verdict-dependent values
// stay unavailable until human-review events exist (T11-05b); the false-fix denominator
// needs an agent_claimed_success source (T11-11). Nothing is derived or estimated.
export const NO_VERDICT_SOURCE = 'no verdict source'
export const NO_CLAIM_SOURCE = 'no agent_claimed_success source'
export const NO_TOOL_CALL_SOURCE = 'no tool-call source'
export const COST_CURRENCY = 'USD'

const unavailable = (reason, fields = {}) => ({ state: 'unavailable', reason, ...fields })
const total = values => values.reduce((sum, value) => sum + value, 0)

// Accepted = 3/3 plus an accepted or edited verdict. No verdict events exist yet (T11-05b).
export const acceptedFixesOf = () => unavailable(NO_VERDICT_SOURCE)

// G3/G4: the figure averages only the accepted fixes that have a value, and always
// carries its coverage. None covered is unavailable; some covered is partial.
export function perAcceptedFix(values) {
  const known = values.filter(Number.isFinite)
  const shared = { n: values.length, coverage: { withValue: known.length, acceptedFixes: values.length } }
  if (values.length === 0) return unavailable('no accepted fixes', shared)
  if (known.length === 0) return unavailable('no coverage', shared)
  const state = known.length === values.length ? 'available' : 'partial'
  return { state, value: total(known) / known.length, numerator: total(known), denominator: known.length, ...shared }
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function reportedAmount(usage, category) {
  const reported = usage.filter(event => event.category === category && event.status === 'reported')
  return reported.length === 0 ? undefined : total(reported.map(event => event.amount))
}

// Per-fix usage readers. `turns` holds modelCalls; `user-turns` holds turnCount and is never turns (C1).
export const FIX_USAGE = {
  'cost-usd': usage => reportedAmount(usage, 'cost-usd'),
  turns: usage => reportedAmount(usage, 'turns'),
  'user-turns': usage => reportedAmount(usage, 'user-turns'),
  tokens: usage => {
    const input = reportedAmount(usage, 'input-tokens')
    const output = reportedAmount(usage, 'output-tokens')
    return input === undefined || output === undefined ? undefined : input + output
  },
}

export const fixUsage = ({ events }) => countedUsage(events.filter(event => event.kind === 'usage'))
const usageValues = (fixes, measure) => fixes.map(fix => FIX_USAGE[measure](fixUsage(fix)))

function perFixMetric(accepted, measure, n) {
  return accepted.state === 'available' ? perAcceptedFix(usageValues(accepted.fixes, measure)) : unavailable(accepted.reason, { n })
}

function turnsToSuccess(accepted, n) {
  const metric = perFixMetric(accepted, 'turns', n)
  return metric.state === 'unavailable' ? metric : { ...metric, median: median(usageValues(accepted.fixes, 'turns')) }
}

function successRate(accepted, n) {
  if (accepted.state !== 'available') return unavailable(accepted.reason, { n, numerator: null, denominator: n })
  if (n === 0) return unavailable('no fix tasks', { n, numerator: 0, denominator: 0 })
  return { state: 'available', value: accepted.fixes.length / n, numerator: accepted.fixes.length, denominator: n, n }
}

export function roadmapMetrics(fixTasks, accepted = acceptedFixesOf(fixTasks)) {
  const n = fixTasks.length
  return { fixTasks: n, successRate: successRate(accepted, n),
    acceptedOnly: accepted.state === 'available' ? { state: 'available', count: accepted.acceptedOnly, n } : unavailable(accepted.reason, { n }),
    turnsToSuccess: turnsToSuccess(accepted, n),
    userTurnsPerAcceptedFix: perFixMetric(accepted, 'user-turns', n),
    tokensPerAcceptedFix: perFixMetric(accepted, 'tokens', n),
    costPerAcceptedFix: { ...perFixMetric(accepted, 'cost-usd', n), currency: COST_CURRENCY },
    toolCallsPerAttempt: unavailable(NO_TOOL_CALL_SOURCE, { n }),
    falseFixRate: unavailable(NO_CLAIM_SOURCE, { n }),
    successByRootCause: unavailable(NO_VERDICT_SOURCE, { n }) }
}
