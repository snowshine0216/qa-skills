import { expect, test } from 'vitest'
import { perAcceptedFix, roadmapMetrics, verdictSummary } from '../../lib/report/track-a-roadmap.mjs'

const usage = (category, amount) => ({ kind: 'usage', usageId: `u-${category}-${amount}`, meterId: 'fix-session', category, amount,
  status: 'reported', cumulative: false, eventTime: '2026-10-15T10:00:00+08:00' })
const fix = (...events) => ({ task: { taskKey: 'Fix' }, events })

test('R2-G3/G4 a per-accepted-fix figure averages only fixes that have a value and always shows coverage', () => {
  expect(perAcceptedFix([])).toEqual({ state: 'unavailable', reason: 'no accepted fixes', n: 0,
    coverage: { withValue: 0, acceptedFixes: 0 } })
  expect(perAcceptedFix([undefined, undefined])).toEqual({ state: 'unavailable', reason: 'no coverage', n: 2,
    coverage: { withValue: 0, acceptedFixes: 2 } })
  expect(perAcceptedFix([0.5, undefined])).toEqual({ state: 'partial', value: 0.5, numerator: 0.5, denominator: 1, n: 2,
    coverage: { withValue: 1, acceptedFixes: 2 } })
  expect(perAcceptedFix([0.5, 1.5])).toEqual({ state: 'available', value: 1, numerator: 2, denominator: 2, n: 2,
    coverage: { withValue: 2, acceptedFixes: 2 } })
})

test('T11-05b item 1 with no review yet the success rate counts every started fix and per-fix figures have no accepted fix', () => {
  const metrics = roadmapMetrics([fix(usage('turns', 9)), fix()])
  expect(metrics).toMatchObject({ fixTasks: 2, successRate: { state: 'available', value: 0, numerator: 0, denominator: 2, n: 2 },
    acceptedOnly: { state: 'available', count: 0, n: 2 },
    turnsToSuccess: { state: 'unavailable', reason: 'no accepted fixes' },
    costPerAcceptedFix: { state: 'unavailable', reason: 'no accepted fixes', currency: 'USD' },
    successByRootCause: { state: 'unavailable', reason: 'no verdicts', n: 0 },
    falseFixRate: { state: 'unavailable', reason: 'no agent_claimed_success source', n: 2 },
    toolCallsPerAttempt: { state: 'unavailable', reason: 'no tool-call source', n: 2 } })
})

test('C1 once accepted fixes exist, cost-usd, turns (modelCalls) and user-turns read per fix with coverage', () => {
  const costed = fix(usage('cost-usd', 0.42), usage('turns', 10), usage('user-turns', 3),
    usage('input-tokens', 1000), usage('output-tokens', 200))
  const uncosted = fix(usage('turns', 20), usage('input-tokens', 500))
  const metrics = roadmapMetrics([costed, uncosted, fix()], { state: 'available', fixes: [costed, uncosted], acceptedOnly: 1 })
  expect(metrics.successRate).toMatchObject({ state: 'available', numerator: 2, denominator: 3, n: 3 })
  expect(metrics.acceptedOnly).toEqual({ state: 'available', count: 1, n: 3 })
  expect(metrics.costPerAcceptedFix).toMatchObject({ state: 'partial', value: 0.42, currency: 'USD',
    coverage: { withValue: 1, acceptedFixes: 2 } })
  expect(metrics.turnsToSuccess).toMatchObject({ state: 'available', value: 15, median: 15, coverage: { withValue: 2, acceptedFixes: 2 } })
  expect(metrics.userTurnsPerAcceptedFix).toMatchObject({ state: 'partial', value: 3 })
  expect(metrics.tokensPerAcceptedFix).toMatchObject({ state: 'partial', value: 1200 })
})

// T11-05b: in-memory fixes with a 3/3 batch (or not) and owner reviews; nothing here is real data.
const minute = value => `2026-10-15T11:${String(value).padStart(2, '0')}:00+08:00`
const CLEAN = { result: 'pass', retries: 0, visibleFailures: 0 }
const FAILED = { result: 'fail', retries: 0, visibleFailures: 1 }
const taskStart = key => ({ kind: 'task-start', owner: 'qa-wdio-fix-jobs', taskKey: key, eventTime: minute(0),
  obligation: { kind: 'wdio-job-failure', failedTc: 'TC1001' } })
const candidate = (key, revision, at) => ({ kind: 'candidate', attempt: revision, candidateRevision: `${key}-c${revision}`, eventTime: minute(at) })
const batch = (key, revision, at, runs = [CLEAN, CLEAN, CLEAN]) => ({ kind: 'rerun-batch', candidateRevision: `${key}-c${revision}`,
  configuration: { tests: ['TC1001'] }, runs, siblingResult: 'pass', eventTime: minute(at) })
const review = (key, revision, at, fields = {}) => ({ kind: 'human-review', candidateRevision: `${key}-c1`, revision,
  verdict: 'accepted', rootCause: 'locator', fixQuality: 'same_as_i_would', eventTime: minute(at), ...fields })
const reviewedFix = (key, reviews, extra = [], runs = undefined) => {
  const events = [taskStart(key), candidate(key, 1, 1), batch(key, 1, 2, runs), ...reviews, ...extra]
  return { task: { taskKey: key, obligation: taskStart(key).obligation }, events }
}

test('T11-05b item 1 edited counts as accepted beside an accepted-only count; rejected and unqualified fixes do not', () => {
  const accepted = reviewedFix('Accepted', [review('Accepted', 1, 3)], [usage('turns', 10)])
  const edited = reviewedFix('Edited', [review('Edited', 1, 3, { verdict: 'edited' })], [usage('turns', 20)])
  const rejected = reviewedFix('Rejected', [review('Rejected', 1, 3, { verdict: 'rejected' })])
  const flaky = reviewedFix('Flaky', [review('Flaky', 1, 3)], [], [CLEAN, CLEAN, FAILED])
  const metrics = roadmapMetrics([accepted, edited, rejected, flaky])
  expect(metrics.successRate).toMatchObject({ state: 'available', value: 0.5, numerator: 2, denominator: 4, n: 4 })
  expect(metrics.acceptedOnly).toEqual({ state: 'available', count: 1, n: 4 })
  expect(metrics.turnsToSuccess).toMatchObject({ state: 'available', value: 15, coverage: { withValue: 2, acceptedFixes: 2 } })
})

test('T11-05b item 1 the latest review revision on a candidate is the one that counts', () => {
  const corrected = reviewedFix('Corrected', [review('Corrected', 2, 4, { verdict: 'rejected' }), review('Corrected', 1, 3)])
  expect(roadmapMetrics([corrected]).successRate).toMatchObject({ numerator: 0, denominator: 1 })
  expect(verdictSummary([corrected]).mix).toEqual({ accepted: 0, edited: 0, rejected: 1 })
})

test('T11-05b item 2 a review left on an older candidate is reset: the fix is pending and outside verdict denominators', () => {
  const reset = reviewedFix('Reset', [review('Reset', 1, 3)], [candidate('Reset', 2, 5), batch('Reset', 2, 6)])
  const reviewed = reviewedFix('Reviewed', [review('Reviewed', 1, 3, { rootCause: 'timing' })])
  const metrics = roadmapMetrics([reset, reviewed])
  expect(metrics.successRate).toMatchObject({ numerator: 1, denominator: 2 })
  expect(metrics.successByRootCause).toEqual({ state: 'available', n: 1,
    byRootCause: [{ rootCause: 'timing', numerator: 1, denominator: 1, value: 1 }] })
  expect(verdictSummary([reset, reviewed])).toMatchObject({ count: 1, pending: 1, mix: { accepted: 1, edited: 0, rejected: 0 } })
})

test('T11-05b item 1 success by root cause splits reviewed fixes by the owner\'s root cause, in checklist order', () => {
  const fixes = [reviewedFix('A', [review('A', 1, 3, { rootCause: 'timing' })]),
    reviewedFix('B', [review('B', 1, 3, { rootCause: 'locator', verdict: 'rejected' })]),
    reviewedFix('C', [review('C', 1, 3, { rootCause: 'locator', verdict: 'edited' })]),
    reviewedFix('Flaky', [review('Flaky', 1, 3, { rootCause: 'timing' })], [], [CLEAN, CLEAN, FAILED])]
  expect(roadmapMetrics(fixes).successByRootCause).toEqual({ state: 'available', n: 4, byRootCause: [
    { rootCause: 'locator', numerator: 1, denominator: 2, value: 0.5 }, { rootCause: 'timing', numerator: 1, denominator: 2, value: 0.5 }] })
})

test('T11-05b N2 a fix with no candidate yet has nothing to review, so it is not pending review', () => {
  const open = { task: { taskKey: 'Open', obligation: taskStart('Open').obligation }, events: [taskStart('Open')] }
  expect(verdictSummary([open, reviewedFix('Waiting', [])])).toMatchObject({ count: 0, pending: 1 })
})

test('T11-05b item 3 the verdict summary counts fix quality and the wrong verdicts the product-bug rule forced, never the answer', () => {
  const forced = reviewedFix('Forced', [review('Forced', 1, 3, { verdict: 'rejected', rootCause: 'product_bug', fixQuality: 'wrong',
    fixQualityRule: 'product-bug-test-change', answeredFixQuality: 'valid_alternative' })])
  const owned = reviewedFix('Owned', [review('Owned', 1, 3, { verdict: 'rejected', fixQuality: 'wrong' })])
  const hacky = reviewedFix('Hacky', [review('Hacky', 1, 3, { verdict: 'edited', rootCause: 'timing', fixQuality: 'hacky' })])
  const summary = verdictSummary([forced, owned, hacky, reviewedFix('Pending', [])])
  expect(summary).toEqual({ count: 3, pending: 1, mix: { accepted: 0, edited: 1, rejected: 2 },
    fixQuality: { same_as_i_would: 0, valid_alternative: 0, hacky: 1, wrong: 2 }, forcedWrong: 1 })
  expect(JSON.stringify(summary)).not.toContain('answeredFixQuality')
})

test('T11-05b item 6 an incomplete marker on any meter leaves the fix not covered for that category', () => {
  const marker = { kind: 'usage', usageId: 'u-turns-marker', meterId: 'other-session', category: 'turns', cumulative: true, incomplete: true,
    eventTime: '2026-10-15T12:00:00+08:00' }
  const accepted = reviewedFix('Resumed', [review('Resumed', 1, 3)], [usage('turns', 10), marker])
  expect(roadmapMetrics([accepted]).turnsToSuccess).toMatchObject({ state: 'unavailable', reason: 'no coverage' })
})

test('T11-05b R8 D4 a stored non-integer turns or user-turns leaves that fix not covered, never rounded', () => {
  const fraction = reviewedFix('Fraction', [review('Fraction', 1, 3)], [usage('turns', 2.5), usage('user-turns', 1.5), usage('cost-usd', 0.5)])
  const whole = reviewedFix('Whole', [review('Whole', 1, 3)], [usage('turns', 4), usage('user-turns', 2)])
  const metrics = roadmapMetrics([fraction, whole])
  expect(metrics.turnsToSuccess).toMatchObject({ state: 'partial', value: 4, coverage: { withValue: 1, acceptedFixes: 2 } })
  expect(metrics.userTurnsPerAcceptedFix).toMatchObject({ state: 'partial', value: 2, coverage: { withValue: 1, acceptedFixes: 2 } })
  expect(metrics.costPerAcceptedFix).toMatchObject({ value: 0.5, coverage: { withValue: 1 } })
})
