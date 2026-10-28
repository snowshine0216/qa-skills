import { expect, it } from 'vitest'
import { coverageForDay } from '../../../lib/dashboard/calendar/coverage.mjs'

const day = { start: Date.parse('2026-10-26T16:00:00Z'),
  end: Date.parse('2026-10-27T16:00:00Z') }
const interval = (start, end) => ({ start, end, bounds: '[start,end)', timeZone: 'Asia/Shanghai' })
const selectedDay = interval('2026-10-26T16:00:00Z', '2026-10-27T16:00:00Z')
const disjointDay = interval('2026-10-30T16:00:00Z', '2026-10-31T16:00:00Z')

const claim = changes => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete', gaps: [],
  window: selectedDay, observedAt: '2026-10-28T00:00:00Z',
  knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }],
  ...changes,
})
const source = (id, claims) => ({ id, coverage: {
  schema: 'qa-progress-calendar-coverage/v1',
  claims: Array.isArray(claims) ? claims : [claims], diagnostics: [],
} })
const complete = claim({})
const unlocatable = claim({ window: null, observedAt: '2026-10-30T00:00:00Z',
  knowledgeCutoff: '2026-10-30T00:00:00Z' })
const expectedAge = { referenceObservedAt: unlocatable.observedAt, days: 2 }

const coverage = sources => coverageForDay(sources, day)
const expectHistorical = result => expect(result).toMatchObject({
  status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
  lastComplete: complete.knowledgeCutoff, lastCompleteAge: expectedAge,
})

it('[AVM-1151-REVIEWFIX5] derives age from overlapping and possibly relevant observations', () => {
  expectHistorical(coverage([source('complete', complete), source('unknown', unlocatable)]))
})

it.each([
  ['null', null],
  ['future', '2026-11-10T00:00:00Z'],
  ['date-only', '2026-11-10'],
  ['invalid', '2026-02-30T00:00:00Z'],
  ['submillisecond', '2026-11-10T00:00:00.0001Z'],
])('[AVM-1151-REVIEWFIX5] excludes known-disjoint %s observations from historical age',
  (_name, observedAt) => {
    const disjoint = claim({ window: disjointDay, observedAt,
      knowledgeCutoff: '2026-11-10T00:00:00Z' })
    for (const sources of [
      [source('complete', complete), source('unknown', unlocatable), source('disjoint', disjoint)],
      [source('disjoint', disjoint), source('unknown', unlocatable), source('complete', complete)],
    ]) expectHistorical(coverage(sources))
  })

it('[AVM-1151-REVIEWFIX5] is invariant to same-source claim order', () => {
  const disjoint = claim({ window: disjointDay, observedAt: '2026-11-10T00:00:00Z',
    knowledgeCutoff: '2026-11-10T00:00:00Z' })
  for (const claims of [[complete, unlocatable, disjoint], [disjoint, unlocatable, complete]]) {
    expectHistorical(coverage([source('combined', claims)]))
  }
})

it('[AVM-1151-REVIEWFIX5] treats exact-end and before-start intervals as disjoint', () => {
  const adjacent = claim({ window: interval('2026-10-27T16:00:00Z', '2026-10-28T16:00:00Z'),
    observedAt: null })
  const before = claim({ window: interval('2026-10-25T16:00:00Z', '2026-10-26T16:00:00Z'),
    observedAt: '2026-11-10T00:00:00Z' })
  expectHistorical(coverage([source('complete', complete), source('unknown', unlocatable),
    source('disjoint', [adjacent, before])]))
})

it.each([
  ['overlapping', claim({ observedAt: null })],
  ['unlocatable', claim({ window: null, observedAt: null })],
  ['invalid interval', claim({ window: { start: 'invalid', end: selectedDay.end }, observedAt: null })],
  ['null claim', null],
])('[AVM-1151-REVIEWFIX5] keeps %s unknown clocks relevant', (_name, uncertain) => {
  expect(coverage([source('complete', complete), source('unknown', unlocatable),
    source('uncertain', uncertain)])).toMatchObject({
    status: 'partial', lastComplete: complete.knowledgeCutoff, lastCompleteAge: null,
  })
})

it.each([
  ['population', { populationKey: 'other' }],
  ['stream', { stream: 'rca' }],
])('[AVM-1151-REVIEWFIX5] isolates known-different %s clocks', (_name, identity) => {
  const different = claim({ ...identity, window: null, observedAt: null })
  expectHistorical(coverage([source('complete', complete), source('unknown', unlocatable),
    source('different', different)]))
})

it('[AVM-1151-REVIEWFIX5] does not create history from a disjoint clock', () => {
  const disjoint = claim({ window: disjointDay, observedAt: null })
  expect(coverage([source('complete', complete), source('disjoint', disjoint)]))
    .toEqual({ status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
      proof: [{ sourceId: 'complete', observedAt: complete.observedAt,
        knowledgeCutoff: complete.knowledgeCutoff, window: complete.window,
        proofRefs: complete.proofRefs }] })
})

it('[AVM-1151-REVIEWFIX5] preserves negative-age and original-string semantics', () => {
  const laterCutoff = claim({ knowledgeCutoff: '2026-11-01T00:00:00Z' })
  const originalOffset = claim({ window: null, observedAt: '2026-10-30T08:00:00+08:00',
    knowledgeCutoff: '2026-10-30T00:00:00.0000Z' })
  expect(coverage([source('complete', laterCutoff), source('unknown', unlocatable)]))
    .toMatchObject({ lastCompleteAge: null })
  expect(coverage([source('complete', complete), source('unknown', originalOffset)]))
    .toMatchObject({ lastCompleteAge: {
      referenceObservedAt: originalOffset.observedAt, days: 2,
    } })
})

it('[AVM-1151-REVIEWFIX5] preserves frozen source values across repeat projection', () => {
  const disjoint = claim({ window: disjointDay, observedAt: null })
  const sources = [source('complete', complete), source('unknown', unlocatable),
    source('disjoint', disjoint)]
  const before = JSON.stringify(sources)
  Object.freeze(sources)
  sources.forEach(item => Object.freeze(item))
  expectHistorical(coverage(sources))
  expectHistorical(coverage(sources))
  expect(JSON.stringify(sources)).toBe(before)
})
