import { expect, it } from 'vitest'
import { coverageForDay } from '../../../lib/dashboard/calendar/coverage.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'

const day = { start: Date.parse('2026-10-26T16:00:00.000Z'),
  end: Date.parse('2026-10-27T16:00:00.000Z') }

const claim = changes => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00.000Z',
  knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [],
  ...changes,
})

const source = (id, value) => ({ id, coverage: {
  schema: 'qa-progress-calendar-coverage/v1', claims: [value], diagnostics: [],
} })

it('[1151-SPEC-P2-OBSERVATION-PRECISION][I11] rejects date-only proof and ordering', () => {
  const completeDate = claim({ observedAt: '2026-10-28' })
  expect(coverageForDay([source('date-only', completeDate)], day)).toMatchObject({
    status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS',
  })

  const partialDate = claim({ observedAt: '2026-10-28', read: 'partial',
    historicalCoverage: 'partial', gaps: [{ code: 'incomplete' }] })
  const completeNoon = claim({ observedAt: '2026-10-28T12:00:00.000Z' })
  expect(coverageForDay([
    source('date-only', partialDate), source('noon', completeNoon),
  ], day)).toMatchObject({
    status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS',
  })
})

it('[1151-SPEC-P2-OBSERVATION-PRECISION] recognizes only authoritative observation clocks', () => {
  for (const changes of [
    { observedAt: '2026-10-28T00:00:00' },
    { observedAt: '2026-02-30T00:00:00Z' },
    { observedAt: '2026-10-28T00:00:00Z', observedPrecision: 'date' },
  ]) {
    expect(coverageForDay([source('unorderable', claim(changes))], day)).toMatchObject({
      status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS',
    })
  }
  expect(coverageForDay([source('offset', claim({
    observedAt: '2026-10-28T08:00:00+08:00',
  }))], day)).toMatchObject({ status: 'complete' })
})

it('[1151-SPEC-P2-CUTOFF-INSTANT][I02] unions adjacent proof with equivalent cutoff instants', () => {
  const first = claim({ window: { ...claim({}).window,
    end: '2026-10-27T04:00:00.000Z' } })
  const second = claim({ window: { ...claim({}).window,
    start: '2026-10-27T04:00:00.000Z' },
  observedAt: '2026-10-29T00:00:00.000Z',
  knowledgeCutoff: '2026-10-30T08:00:00+08:00' })
  expect(Date.parse(first.knowledgeCutoff)).toBe(Date.parse(second.knowledgeCutoff))
  for (const sources of [[source('a', first), source('b', second)],
    [source('b', second), source('a', first)]]) {
    expect(coverageForDay(sources, day)).toMatchObject({
      status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
    })
  }
})

it.each([
  ['missing', null],
  ['invalid', { start: 'invalid', end: '2026-10-27T16:00:00.000Z' }],
  ['reversed', { start: '2026-10-27T16:00:00.000Z', end: '2026-10-26T16:00:00.000Z' }],
])('[1151-ADV-P2-UNLOCATABLE-INTERVAL][I15] retains %s admitted uncertainty',
  (_kind, window) => {
    const complete = claim({ observedAt: '2026-10-28T00:00:00.000Z' })
    const failed = claim({ window, read: 'failed', historicalCoverage: 'partial',
      observedAt: '2026-10-29T00:00:00.000Z', gaps: [{ code: 'failed-history' }] })
    for (const sources of [[source('old', complete), source('uncertain', failed)],
      [source('uncertain', failed), source('old', complete)]]) {
      const coverage = coverageForDay(sources, day)
      expect(coverage).toMatchObject({
        status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
        lastComplete: complete.knowledgeCutoff,
      })
      const projection = projectCalendar({ records: [], sources,
        range: calendarRange('2026-10-27', '2026-10-27') })
      expect(projection.days[0].rtt.status).toBe('partial')
    }
  })

it('[1151-SPEC-P2-CUTOFF-INSTANT] orders historical witnesses by actual instant', () => {
  const earlier = claim({ observedAt: '2026-10-29T00:00:00.000Z',
    knowledgeCutoff: '2026-10-30T08:00:00+08:00' })
  const later = claim({ observedAt: '2026-10-29T01:00:00.000Z',
    knowledgeCutoff: '2026-10-29T23:00:00-02:00' })
  const current = claim({ observedAt: '2026-10-29T02:00:00.000Z',
    knowledgeCutoff: '2026-10-31T00:00:00.000Z', read: 'partial',
    historicalCoverage: 'partial', gaps: [{ code: 'incomplete' }] })
  expect(Date.parse(later.knowledgeCutoff)).toBeGreaterThan(Date.parse(earlier.knowledgeCutoff))
  expect(later.knowledgeCutoff.localeCompare(earlier.knowledgeCutoff)).toBeLessThan(0)
  expect(coverageForDay([source('earlier', earlier), source('later', later),
    source('current', current)], day)).toMatchObject({
    status: 'partial', lastComplete: later.knowledgeCutoff,
  })
})

it('[1151-SPEC-P2-CUTOFF-INSTANT] keeps same-actual observation ties as one cohort', () => {
  const complete = claim({ observedAt: '2026-10-28T00:00:00.000Z' })
  const partial = claim({ observedAt: '2026-10-28T08:00:00+08:00', read: 'partial',
    historicalCoverage: 'partial', gaps: [{ code: 'incomplete' }] })
  expect(Date.parse(complete.observedAt)).toBe(Date.parse(partial.observedAt))
  expect(coverageForDay([source('complete', complete), source('partial', partial)], day))
    .toMatchObject({ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: null })
})

it('[AVM-1151-REVIEWFIX2-PRECISION] keeps distinct sub-millisecond cutoffs separate', () => {
  const first = claim({ window: { ...claim({}).window, end: '2026-10-27T04:00:00.000Z' },
    knowledgeCutoff: '2026-10-30T00:00:00.0001Z', observedPrecision: 'timestamp',
    metadata: { sourceClock: 'fractional' } })
  const second = claim({ window: { ...claim({}).window, start: '2026-10-27T04:00:00.000Z' },
    observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.0002Z' })
  expect(Date.parse(first.knowledgeCutoff)).toBe(Date.parse(second.knowledgeCutoff))
  const cutoffSources = [source('a', first), source('b', second)]
  const retainedBytes = JSON.stringify(cutoffSources)
  for (const sources of [cutoffSources, [...cutoffSources].reverse()]) {
    expect(coverageForDay(sources, day).status).toBe('partial')
  }
  expect(JSON.stringify(cutoffSources)).toBe(retainedBytes)
})

it('[AVM-1151-REVIEWFIX2-PRECISION] qualifies an unrepresentable observation alone', () => {
  const observation = claim({ observedAt: '2026-10-28T00:00:00.0001Z' })
  expect(coverageForDay([source('observation', observation)], day)).toMatchObject({
    status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS',
  })
})

it('[AVM-1151-REVIEWFIX2-PRECISION] preserves a positive sub-millisecond window gap', () => {
  const subMillisecondGap = [
    source('left', claim({ window: { ...claim({}).window,
      end: '2026-10-27T04:00:00.0001Z' } })),
    source('right', claim({ window: { ...claim({}).window,
      start: '2026-10-27T04:00:00.0002Z' } })),
  ]
  expect(coverageForDay(subMillisecondGap, day)).toMatchObject({
    status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
  })
})

it('[AVM-1151-REVIEWFIX2-PRECISION] accepts exactly representable trailing-zero fractions', () => {
  const first = claim({ window: { ...claim({}).window, end: '2026-10-27T04:00:00.0000Z' },
    observedAt: '2026-10-28T00:00:00.123000Z', knowledgeCutoff: '2026-10-30T00:00:00.0000Z' })
  const second = claim({ window: { ...claim({}).window, start: '2026-10-27T04:00:00.000Z' },
    observedAt: '2026-10-29T00:00:00.123Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z' })
  const result = coverageForDay([source('a', first), source('b', second)], day)
  expect(result).toMatchObject({ status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN' })
  expect(result.proof.map(item => item.knowledgeCutoff)).toEqual([
    first.knowledgeCutoff, second.knowledgeCutoff,
  ])
  expect(result.proof.map(item => item.observedAt)).toEqual([first.observedAt, second.observedAt])
  expect(result.proof.map(item => item.proofRefs)).toEqual([first.proofRefs, second.proofRefs])
})

it('derives historical age from the latest comparable evidence clock', () => {
  const older = claim({ observedAt: '2026-10-28T00:00:00.000Z',
    knowledgeCutoff: '2026-10-28T00:00:00.000Z' })
  const current = claim({ observedAt: '2026-10-29T00:00:00.000Z',
    knowledgeCutoff: '2026-10-29T00:00:00.000Z', read: 'partial',
    historicalCoverage: 'partial', gaps: [{ code: 'incomplete' }] })
  expect(coverageForDay([source('older', older), source('current', current)], day))
    .toMatchObject({ status: 'partial', lastComplete: older.knowledgeCutoff,
      lastCompleteAge: { referenceObservedAt: current.observedAt, days: 1 } })
})

it.each([
  ['unknown reference', { observedAt: '2026-10-29' }],
  ['negative elapsed age', { observedAt: '2026-10-29T00:00:00.000Z' }],
])('leaves historical age unavailable for %s', (_name, changes) => {
  const older = claim({ observedAt: '2026-10-28T00:00:00.000Z',
    knowledgeCutoff: '2026-10-30T00:00:00.000Z' })
  const current = claim({ ...changes, read: 'partial', historicalCoverage: 'partial',
    gaps: [{ code: 'incomplete' }] })
  expect(coverageForDay([source('older', older), source('current', current)], day))
    .toMatchObject({ status: 'partial', lastComplete: older.knowledgeCutoff,
      lastCompleteAge: null })
})
