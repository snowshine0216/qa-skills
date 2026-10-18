import { expect, test } from 'vitest'
import { outcomeSummary } from '../../lib/metrics/outcomes.mjs'
import { resourceTotals } from '../../lib/metrics/resources.mjs'
import { costPerVerified } from '../../lib/metrics/cost.mjs'

const tasks = dispositions => dispositions.map((disposition, index) => ({ taskKey: `t${index}`, disposition, pendingReason: 'unknown' }))

test('zero starts give no ratio and V=0 gives no efficiency ratio', () => {
  expect(outcomeSummary([]).verifiedShare).toEqual({ state: 'unavailable', reason: 'no-qualifying-starts' })
  expect(costPerVerified({ verified: 0, usage: [], complete: true })).toEqual({ state: 'unavailable', reason: 'no-verified-tasks' })
})

test('two verified and one blocked task delivered by one PR stay V2/P1', () => {
  expect(outcomeSummary(tasks(['V', 'V', 'P']))).toMatchObject({ S: 3, V: 2, P: 1, U: 0 })
})

test('complete rated same-cohort cost divides once by V, including failed and shared work', () => {
  const usage = [{ amount: 100, status: 'reported', price: { rate: 0.01, currency: 'USD', priceTableVersion: 'p1' }, allocation: { task: 'U1' } },
    { amount: 50, status: 'reported', price: { rate: 0.02, currency: 'USD', priceTableVersion: 'p1' }, allocation: { sharedBucket: 'b', tasks: ['V1', 'V2'] } }]
  expect(costPerVerified({ verified: 2, usage, complete: true })).toEqual({ state: 'available', value: 1, currency: 'USD', total: 2 })
})

test('overlapping cumulative and incremental reports of one meter category are counted once', () => {
  const totals = resourceTotals([
    { meterId: 'm', category: 'reasoning-tokens', cumulative: true, amount: 5, status: 'reported', eventTime: '2026-10-15T10:00:00+08:00' },
    { meterId: 'm', category: 'reasoning-tokens', cumulative: true, amount: 12, status: 'reported', eventTime: '2026-10-15T10:05:00+08:00' },
    { meterId: 'n', category: 'reasoning-tokens', cumulative: false, amount: 3, status: 'estimated', eventTime: '2026-10-15T10:06:00+08:00' }])
  expect(totals['reasoning-tokens']).toEqual({ amount: 12, status: 'reported', estimated: 3, unit: null })
})
