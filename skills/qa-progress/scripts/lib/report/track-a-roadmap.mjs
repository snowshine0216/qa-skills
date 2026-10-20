import { countedUsage, isIncomplete, isInvalidTurns } from '../metrics/resources.mjs'
import { taskOutcome } from '../metrics/disposition.mjs'
import { FIX_QUALITIES, PRODUCT_BUG_RULE, ROOT_CAUSES, VERDICTS } from '../recorder/contract.mjs'
import { currentCandidateOf, reviewHeadOf } from '../review/review-card.mjs'

// Roadmap Track A metrics for one start cohort (spec R-T11-03; ADR-0039 §3 as amended
// on 2026-10-19 by C1 and rulings R2). The fix task is the unit. Verdicts are the owner's
// `human-review` answers (T11-05b); the false-fix denominator needs an
// agent_claimed_success source (T11-11). Nothing is derived or estimated.
export const NO_CLAIM_SOURCE = 'no agent_claimed_success source'
export const NO_TOOL_CALL_SOURCE = 'no tool-call source'
export const COST_CURRENCY = 'USD'
const ACCEPTING_VERDICTS = ['accepted', 'edited']

const unavailable = (reason, fields = {}) => ({ state: 'unavailable', reason, ...fields })
const total = values => values.reduce((sum, value) => sum + value, 0)
const countEach = (values, names) => Object.fromEntries(names.map(name => [name, values.filter(value => value === name).length]))

// Item 2: only the latest revision on the task's current candidate counts. A review of an
// older candidate was reset by the newer one, so that fix is pending again.
export function verdictOf({ events }) {
  const candidate = currentCandidateOf(events)
  return candidate ? reviewHeadOf(events, candidate.candidateRevision) : null
}

// Pending review (N2): a current candidate with no review on it. A fix with no candidate
// yet has nothing to review, so the verdict evidence and the blocker count the same fixes.
export const awaitsReview = fix => currentCandidateOf(fix.events) !== null && verdictOf(fix) === null

const reviewedOf = fixTasks => fixTasks.filter(fix => verdictOf(fix) !== null)
const isQualified = ({ task, events }) => taskOutcome(events, task.obligation).disposition === 'V'
const isAccepted = fix => isQualified(fix) && ACCEPTING_VERDICTS.includes(verdictOf(fix).verdict)

// Accepted = 3/3 plus an accepted or edited verdict (owner ruling 2026-10-19), with accepted-only beside it.
export function acceptedFixesOf(fixTasks) {
  const fixes = reviewedOf(fixTasks).filter(isAccepted)
  return { state: 'available', fixes, acceptedOnly: fixes.filter(fix => verdictOf(fix).verdict === 'accepted').length }
}

// Verdict count and mix over reviewed fixes only; item 3 counts the wrong verdicts the
// product-bug rule forced. The owner's answeredFixQuality is never read here.
export function verdictSummary(fixTasks) {
  const verdicts = reviewedOf(fixTasks).map(verdictOf)
  return { count: verdicts.length, pending: fixTasks.filter(awaitsReview).length,
    mix: countEach(verdicts.map(review => review.verdict), VERDICTS),
    fixQuality: countEach(verdicts.map(review => review.fixQuality), FIX_QUALITIES),
    forcedWrong: verdicts.filter(review => review.fixQualityRule === PRODUCT_BUG_RULE).length }
}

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

// An incomplete re-read on any meter (ruling L1) or a stored non-integer turn count (R8 D4)
// leaves the whole category not covered.
function reportedAmount(usage, category) {
  const counted = usage.filter(event => event.category === category)
  if (counted.some(event => isIncomplete(event) || isInvalidTurns(event))) return undefined
  const reported = counted.filter(event => event.status === 'reported')
  return reported.length === 0 ? undefined : total(reported.map(event => event.amount))
}

// Per-fix usage readers. `turns` holds modelCalls; `user-turns` holds turnCount and is never turns (C1).
// Tokens are input + output, which equals grok's own totalTokens; cached-read and reasoning tokens sit
// inside them. Whether cache-creation tokens do is unverified: they were 0 in every live session checked.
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

const perFixMetric = (accepted, measure) => perAcceptedFix(usageValues(accepted.fixes, measure))

function turnsToSuccess(accepted) {
  const metric = perFixMetric(accepted, 'turns')
  return metric.state === 'unavailable' ? metric : { ...metric, median: median(usageValues(accepted.fixes, 'turns')) }
}

function successRate(accepted, n) {
  if (n === 0) return unavailable('no fix tasks', { n, numerator: 0, denominator: 0 })
  return { state: 'available', value: accepted.fixes.length / n, numerator: accepted.fixes.length, denominator: n, n }
}

// The same rate split by the owner's root cause; pending fixes have none, so they stay out.
function successByRootCause(fixTasks, accepted) {
  const reviewed = reviewedOf(fixTasks)
  if (reviewed.length === 0) return unavailable('no verdicts', { n: 0 })
  const rateFor = rootCause => {
    const denominator = reviewed.filter(fix => verdictOf(fix).rootCause === rootCause).length
    const numerator = accepted.fixes.filter(fix => verdictOf(fix).rootCause === rootCause).length
    return { rootCause, numerator, denominator, value: numerator / denominator }
  }
  const named = ROOT_CAUSES.filter(rootCause => reviewed.some(fix => verdictOf(fix).rootCause === rootCause))
  return { state: 'available', n: reviewed.length, byRootCause: named.map(rateFor) }
}

export function roadmapMetrics(fixTasks, accepted = acceptedFixesOf(fixTasks)) {
  const n = fixTasks.length
  return { fixTasks: n, successRate: successRate(accepted, n),
    acceptedOnly: { state: 'available', count: accepted.acceptedOnly, n },
    turnsToSuccess: turnsToSuccess(accepted),
    userTurnsPerAcceptedFix: perFixMetric(accepted, 'user-turns'),
    tokensPerAcceptedFix: perFixMetric(accepted, 'tokens'),
    costPerAcceptedFix: { ...perFixMetric(accepted, 'cost-usd'), currency: COST_CURRENCY },
    toolCallsPerAttempt: unavailable(NO_TOOL_CALL_SOURCE, { n }),
    falseFixRate: unavailable(NO_CLAIM_SOURCE, { n }),
    successByRootCause: successByRootCause(fixTasks, accepted) }
}
