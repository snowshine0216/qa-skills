import { expect, test } from 'vitest'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { firstToDoneAt, deriveCompletions } from '../../../../../skills/customer-defect-trends/scripts/lib/clock/firstToDone.mjs'
import { deriveTiming } from '../../../../../skills/customer-defect-trends/scripts/lib/clock/timing.mjs'
import { summarizeLeadTimes, aggregateLeadTime } from '../../../../../skills/customer-defect-trends/scripts/lib/clock/leadTime.mjs'
import { snapshot, issue, event, initialFields, q3Cutoff } from '../fixtures/history.mjs'

const projected = record => projectCustomerCohorts(snapshot([record]), { Q3: q3Cutoff }).quarters.Q3
const history = events => ({ ...issue().history, total: events.length, pages: [{ startAt: 0, total: events.length, events }] })
const changelog = () => issue().history.pages[0].events.map(item => ({ created: item.at,
  items: [{ field: 'status', fromString: item.changes.statusId === 'done' ? 'Open' : 'Done',
    toString: item.changes.statusId === 'done' ? 'Done' : 'Open' }] }))

test('new latest Fixed remains 62 days while every-resolution first Done lead time remains 31 days', () => {
  const record = issue(), changes = changelog(), before = structuredClone(changes)
  const first = firstToDoneAt({ changelog: changes, statusCategory: 'done' })
  expect(first).toBe('2026-08-01T00:00:00+08:00')
  expect(deriveCompletions({ changelog: changes, statusCategory: 'done' })).toMatchObject({
    firstCompletionAt: '2026-08-01T00:00:00+08:00', latestCompletionAt: '2026-09-01T00:00:00+08:00' })
  const timing = deriveTiming({ key: record.key, created: record.created, statusCategory: 'done',
    changelog: changes, snapshotAt: q3Cutoff })
  expect(timing).toMatchObject({ durationDays: 31, durationStatus: 'measured' })
  expect(summarizeLeadTimes([timing])).toMatchObject({ nDone: 1, nLeadTimeMeasured: 1, medianDays: 31, p75Days: 31 })
  expect(projected(record)).toMatchObject({ sample: 1, median: 62 })
  expect(aggregateLeadTime([31, 62])).toMatchObject({ medianDays: 46.5, p75Days: 62 })
  expect(changes).toEqual(before)
})

test('legacy presence-based fallback remains while new Fixed clock rejects resolutiondate fallback', () => {
  const record = issue({ history: { ...history([]), initial: { at: issue().created,
    fields: { ...initialFields(), statusId: 'done', resolution: 'Fixed' } } }, resolutiondate: '2026-09-01T00:00:00+08:00' })
  expect(firstToDoneAt({ changelog: [], statusCategory: 'done', resolutiondate: record.resolutiondate }))
    .toBe(record.resolutiondate)
  expect(firstToDoneAt({ statusCategory: 'done', resolutiondate: record.resolutiondate })).toBeNull()
  expect(projected(record)).toMatchObject({ eligible: 1, fixed: 1, sample: 0, missing: 1, median: null })
})

test('inclusive Done entry at mature cutoff and later reopen preserve the historical snapshot', () => {
  const events = [event('cutoff-done', q3Cutoff, { statusId: 'done', resolution: 'Fixed' }),
    event('after-reopen', '2026-10-31T00:00:01+08:00', { statusId: 'open', resolution: null })]
  expect(projected(issue({ history: history(events) }))).toMatchObject({ fixed: 1, sample: 1, median: 122 })
  const later = projectCustomerCohorts(snapshot([issue({ history: history(events) })]),
    { Q3: '2026-11-01T00:00:00+08:00' }).quarters.Q3
  expect(later).toMatchObject({ fixed: 0, sample: 0, unresolved: 1 })
})

test('reopened, Non-Fixed, Done-to-Done, unknown resolution and negative clocks retain distinct census', () => {
  const base = issue().history.pages[0].events
  const records = [issue({ key: 'BCIN-1', history: history(base.slice(0, 2)) }),
    issue({ key: 'BCIN-2', history: history([event('duplicate', '2026-08-01T00:00:00+08:00', { statusId: 'done', resolution: 'Duplicate' })]) }),
    issue({ key: 'BCIN-3', history: history([...base, event('done-update', '2026-09-10T00:00:00+08:00', { statusId: 'closed' })]) }),
    issue({ key: 'BCIN-4', history: history([event('unknown', '2026-08-01T00:00:00+08:00', { statusId: 'done', resolution: null })]) }),
    issue({ key: 'BCIN-5', history: history([event('negative', '2026-06-30T00:00:00+08:00', { statusId: 'done', resolution: 'Fixed' })]) })]
  const result = projectCustomerCohorts(snapshot(records), { Q3: q3Cutoff }).quarters.Q3
  expect(result).toMatchObject({ eligible: 5, fixed: 2, sample: 1, median: 62, unresolved: 1,
    invalid: 1, unknownDisposition: 1, dispositions: { Duplicate: 1 }, fixedProportion: null })
  expect(result.issues[0].agingDays).toBe(122)
})
