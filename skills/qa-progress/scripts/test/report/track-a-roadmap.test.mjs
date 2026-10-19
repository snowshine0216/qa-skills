import { expect, test } from 'vitest'
import { perAcceptedFix, roadmapMetrics } from '../../lib/report/track-a-roadmap.mjs'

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

test('R2-G1 without a verdict source every verdict metric is unavailable; false fixes need agent_claimed_success', () => {
  const metrics = roadmapMetrics([fix(usage('turns', 9)), fix()])
  const noVerdict = { state: 'unavailable', reason: 'no verdict source', n: 2 }
  expect(metrics).toMatchObject({ fixTasks: 2, successRate: { ...noVerdict, numerator: null, denominator: 2 },
    acceptedOnly: noVerdict, turnsToSuccess: noVerdict, userTurnsPerAcceptedFix: noVerdict, tokensPerAcceptedFix: noVerdict,
    costPerAcceptedFix: { ...noVerdict, currency: 'USD' }, successByRootCause: noVerdict,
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
