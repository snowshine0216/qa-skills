import { it, expect } from 'vitest'
import { scenario, search, calendar, pr1, reopen } from './fixtures/current-policy.mjs'
const cases = [
  ['unchanged-outage', 'synthetic-owner', 'outage', 4, 4, 6],
  ['changed-outage', 'new-owner', 'outage', 0, 0, 0],
  ['missing-outage', null, 'outage', 0, 0, 0],
  ['changed-empty', 'new-owner', 'empty', 0, 0, 0],
  ['changed-omission', 'new-owner', 'omission', 0, 0, 0],
  ['changed-returned', 'new-owner', 'all', 0, 0, 0],
]
function expectMeasures(value, confirmed, fixed, total) {
  const expected = { confirmationCoverage: { k: confirmed, n: 5 }, tcFixRate: { k: fixed, n: total } }
  expect(value.pr.span).toMatchObject(expected)
  expect(value.pr.days.map(day => day.date)).toEqual(['2026-10-30'])
  expect(value.pr.days[0]).toMatchObject(expected)
  expect(value.pr.details.map(pr => pr.number).sort()).toEqual([1, 2, 3, 4, 5])
}
it.each(cases)('uses captured current policy independently of search presence: %s', async (name, reviewer, mode, confirmed, fixed, total) => {
  await scenario(async ({ sync, transport, evidence, dbPath, bytes }) => {
    const initial = (await sync('initial')).calendar, original = bytes()
    expectMeasures(initial, 4, 4, 6)
    transport.approvedReviewer = reviewer; transport.searchPage = search(mode)
    const { calendar: current, attempt } = await sync(name)
    expectMeasures(current, confirmed, fixed, total)
    for (const before of initial.pr.details) {
      const after = current.pr.details.find(pr => pr.number === before.number)
      for (const field of ['facts', 'observedAt', 'suggestionHistory', 'confirmationHistory']) expect(after[field]).toEqual(before[field])
      if (after.confirmation.state !== 'ambiguous') {
        for (const field of ['answer', 'revision', 'recordedAt']) expect(after.confirmation[field]).toEqual(before.confirmation[field])
      }
    }
    if (reviewer !== 'synthetic-owner' && mode !== 'all') expect(pr1(current).confirmation).toMatchObject({ state: 'unavailable', gap: 'HUMAN_REVIEWER_REQUIRED' })
    expect(attempt.request.requestedSources[0].descriptor.sourceReader.approvedReviewer).toBe(reviewer)
    expect(bytes()).toEqual(original)
    expect(reopen(dbPath)).toEqual(evidence())
  })
})
it('applies same authority across actual changed primary Sync dates without borrowing source clocks', async () => {
  await scenario(async ({ sync, transport }) => {
    const initial = (await sync('initial')).calendar
    transport.approvedReviewer = 'new-owner'; transport.searchPage = search('empty')
    const current = (await sync('other-dates', { syncStart: '2026-10-29', syncEnd: '2026-10-29' })).calendar
    expectMeasures(current, 0, 0, 0)
    expect(pr1(current).observedAt).toEqual(pr1(initial).observedAt)
    expect(pr1(current).confirmation.recordedAt).toEqual(pr1(initial).confirmation.recordedAt)
  })
})
it.each(['new-owner', null])('does not let retry A refresh old policy beyond newer primary B: %s', async reviewer => {
  await scenario(async ({ sync, retry, transport, evidence }) => {
    transport.searchPage = search('partial')
    const primaryA = await sync('primary-a')
    transport.approvedReviewer = reviewer; transport.searchPage = search('outage')
    const primaryB = await sync('primary-b')
    expectMeasures(primaryB.calendar, 0, 0, 0)
    expectMeasures(await retry(primaryA.attempt, 'retry-a'), 0, 0, 0)
    expect(calendar(evidence()).pr.details.every(pr => pr.confirmation.state !== 'confirmed')).toBe(true)
    expectMeasures(await retry(primaryB.attempt, 'retry-b'), 0, 0, 0)
  })
})
