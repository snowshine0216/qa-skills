import { expect, test } from 'vitest'
import { countedUsage, resourceTotals } from '../../lib/metrics/resources.mjs'

// T11-05b items 5 and 6: one grok session is one meter; every read records its session totals cumulatively.
const at = hour => `2026-10-15T${String(hour).padStart(2, '0')}:00:00+08:00`
const reading = (hour, amount, fields = {}) => ({ kind: 'usage', meterId: 'grok:s-1', usageId: 's-1:turns', allocation: { task: 'Fix' },
  category: 'turns', amount, status: 'reported', cumulative: true, unit: 'turns', eventTime: at(hour), ...fields })
const incompleteReread = (hour, fields = {}) => ({ kind: 'usage', meterId: 'grok:s-1', usageId: 's-1:turns', allocation: { task: 'Fix' },
  category: 'turns', cumulative: true, incomplete: true, eventTime: at(hour), ...fields })

test('T11-05b item 5 the latest cumulative reading wins whatever order the records arrive in', () => {
  const first = reading(10, 10)
  const reread = reading(12, 25)
  expect(countedUsage([reread, first])).toEqual([reread])
  expect(countedUsage([first, reread])).toEqual([reread])
})

test('T11-05b item 5 a later cumulative total replaces the earlier one under the same usageId and is never added to it', () => {
  expect(resourceTotals([reading(12, 25), reading(10, 10)]).turns).toMatchObject({ amount: 25, status: 'reported' })
})

test('T11-05b item 5 a re-read usageId still competes on its latest time with the meter\'s other usageIds', () => {
  const firstRead = reading(10, 5, { usageId: 's-1:turns:a' })
  const other = reading(11, 7, { usageId: 's-1:turns:b' })
  const reread = reading(12, 9, { usageId: 's-1:turns:a' })
  expect(countedUsage([firstRead, other, reread])).toEqual([reread])
})

test('T11-05b item 6 an incomplete re-read leaves a valueless latest record, so the stale total never counts', () => {
  const marker = incompleteReread(12)
  expect(countedUsage([marker, reading(10, 10)])).toEqual([marker])
  expect(resourceTotals([reading(10, 10), marker]).turns).toMatchObject({ amount: null, status: 'incomplete' })
})

test('T11-05b item 6 a complete re-read after an incomplete one replaces the marker', () => {
  const complete = reading(14, 30)
  expect(countedUsage([complete, incompleteReread(12), reading(10, 10)])).toEqual([complete])
})

test('T11-05b item 6 an incomplete meter keeps the whole category incomplete beside another complete meter', () => {
  const otherMeter = reading(10, 8, { meterId: 'grok:s-2', usageId: 's-2:turns' })
  expect(resourceTotals([otherMeter, incompleteReread(12)]).turns).toMatchObject({ amount: null, status: 'incomplete' })
})
