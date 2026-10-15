import { expect, test } from 'vitest'
import { projectCustomerCohorts } from '../../../customer-cohorts/projection/project.mjs'
import { snapshot, issue, q3Cutoff } from '../fixtures/history.mjs'

const project = supplied => projectCustomerCohorts(supplied, { Q3: q3Cutoff }).quarters.Q3
test.each([
  ['missing page', history => ({ ...history, total: 4, pages: history.pages.map(page => ({ ...page, total: 4 })) })],
  ['gap', history => ({ ...history, pages: history.pages.map(page => ({ ...page, startAt: 1 })) })],
  ['duplicate substitution', history => ({ ...history, pages: [{ ...history.pages[0],
    events: [history.pages[0].events[0], history.pages[0].events[0], history.pages[0].events[2]] }] })],
  ['presence only', history => ({ ...history, authoritative: false, historyComplete: true })],
  ['partial', history => ({ ...history, status: 'partial' })],
  ['unknown page total', history => ({ ...history, total: undefined })],
  ['short coverage', history => ({ ...history, observedThrough: '2026-10-01T00:00:00+08:00' })]
])('%s history withholds latest-Fixed sample and full-cohort rate', (_name, change) => {
  const original = issue(), supplied = snapshot([{ ...original, history: change(original.history),
    resolutiondate: '2026-09-01T00:00:00+08:00' }])
  const result = project(supplied)
  expect(result.sample).toBe(0)
  expect(result.issues[0].clock.state).toBe('missing')
  expect(result.unknownState).toBe(1)
  expect(result.fixedProportion).toBeNull()
})

test('unmapped status and denied authoritative source never infer Done or Fixed from a status name', () => {
  const unmapped = snapshot(); unmapped.mapping.statuses = { open: 'indeterminate' }
  const denied = snapshot(); denied.sources[0].status = 'denied'
  for (const supplied of [unmapped, denied]) {
    expect(project(supplied)).toMatchObject({ sample: 0, unknownState: 1, fixedProportion: null })
  }
})

test('complete pagination accepts out-of-order pages and events without mutating frozen input', () => {
  const original = issue(), events = original.history.pages[0].events
  const supplied = snapshot([{ ...original, history: { ...original.history,
    pages: [{ startAt: 2, total: 3, events: [events[2]] }, { startAt: 0, total: 3, events: events.slice(0, 2).reverse() }] } }])
  const before = structuredClone(supplied)
  expect(project(supplied)).toMatchObject({ eligible: 1, fixed: 1, sample: 1, median: 62 })
  expect(supplied).toEqual(before)
})

test('malformed actual closure instant is an invalid clock, and source coverage contradictions stay unknown', () => {
  const malformed = snapshot(); malformed.issues[0].history.pages[0].events.at(-1).at = 'not-an-instant'
  expect(project(malformed)).toMatchObject({ eligible: 1, sample: 0, invalid: 1, unknownState: 1, fixedProportion: null })
  const contradicted = snapshot(); contradicted.issues[0].history.observedThrough = q3Cutoff
  contradicted.issues[0].history.pages[0].events.at(-1).at = '2026-11-01T00:00:00+08:00'
  expect(project(contradicted)).toMatchObject({ sample: 0, unknownState: 1, fixedProportion: null })
})
