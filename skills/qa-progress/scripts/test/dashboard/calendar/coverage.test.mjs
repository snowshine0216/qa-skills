import { expect, it } from 'vitest'
import { coverageForDay } from '../../../lib/dashboard/calendar/coverage.mjs'

const day = { start: Date.parse('2026-10-26T16:00:00.000Z'),
  end: Date.parse('2026-10-27T16:00:00.000Z') }
const claim = (start, end, changes = {}) => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start, end, bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-28T00:00:00.000Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }], gaps: [], ...changes,
})
const source = (id, claims) => ({ id, coverage: {
  schema: 'qa-progress-calendar-coverage/v1', claims, diagnostics: [],
} })

it('unions only same-cutoff complete fragments and exposes a one-millisecond hole', () => {
  const first = claim('2026-10-26T16:00:00.000Z', '2026-10-27T04:00:00.000Z')
  const second = claim('2026-10-27T04:00:00.000Z', '2026-10-27T16:00:00.000Z')
  expect(coverageForDay([source('a', [first]), source('b', [second])], day).status).toBe('complete')

  const gap = claim('2026-10-27T04:00:00.001Z', '2026-10-27T16:00:00.000Z')
  expect(coverageForDay([source('a', [first]), source('b', [gap])], day))
    .toMatchObject({ status: 'partial', reason: 'COVERAGE_INTERVAL_GAP' })

  const otherCutoff = { ...second, knowledgeCutoff: '2026-10-29T00:00:00.000Z' }
  expect(coverageForDay([source('a', [first]), source('b', [otherCutoff])], day).status)
    .toBe('partial')
})

it('uses the latest observation independent of admission order and retains last-complete provenance', () => {
  const complete = claim('2026-10-26T16:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-28T00:00:00.000Z',
  })
  const partial = claim('2026-10-26T16:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    read: 'partial', observedAt: '2026-10-29T00:00:00.000Z',
    knowledgeCutoff: '2026-10-29T00:00:00.000Z', gaps: [{ code: 'current-state-only' }],
  })
  for (const sources of [[source('old', [complete]), source('new', [partial])],
    [source('new', [partial]), source('old', [complete])]]) {
    expect(coverageForDay(sources, day)).toMatchObject({
      status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL',
      lastComplete: '2026-10-28T00:00:00.000Z',
    })
  }
})

it('applies observation precedence only where retained coverage intervals overlap', () => {
  const first = claim('2026-10-26T16:00:00.000Z', '2026-10-27T04:00:00.000Z', {
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  const second = claim('2026-10-27T04:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  const full = claim(first.window.start, second.window.end, {
    observedAt: first.observedAt, knowledgeCutoff: first.knowledgeCutoff,
  })

  for (const sources of [[source('first', [first]), source('second', [second])],
    [source('second', [second]), source('first', [first])]]) {
    expect(coverageForDay(sources, day)).toMatchObject({
      status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
    })
  }
  expect(coverageForDay([source('full', [full]), source('second', [second])], day))
    .toMatchObject({ status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN' })
})

it('keeps current nonoverlap proof and a historical complete witness when newer overlap is partial', () => {
  const full = claim('2026-10-26T16:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  const partial = claim('2026-10-27T04:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    read: 'partial', observedAt: '2026-10-29T00:00:00.000Z',
    knowledgeCutoff: '2026-10-30T00:00:00.000Z', gaps: [{ code: 'current-state-only' }],
  })
  expect(coverageForDay([source('old', [full]), source('new', [partial])], day)).toMatchObject({
    status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL',
    lastComplete: '2026-10-30T00:00:00.000Z',
  })
  const adjacent = { ...partial, window: { ...partial.window,
    start: '2026-10-27T16:00:00.000Z', end: '2026-10-28T04:00:00.000Z' } }
  expect(coverageForDay([source('old', [full]), source('adjacent', [adjacent])], day).status)
    .toBe('complete')
})

it('treats equal-clock and unknown-clock overlap as ambiguous without inventing history', () => {
  const full = claim('2026-10-26T16:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  const partial = claim('2026-10-27T04:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    read: 'partial', observedAt: full.observedAt, knowledgeCutoff: full.knowledgeCutoff,
    gaps: [{ code: 'current-state-only' }],
  })
  expect(coverageForDay([source('full', [full]), source('partial', [partial])], day))
    .toMatchObject({ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: null })
  expect(coverageForDay([source('full', [full]), source('unknown', [{ ...partial,
    observedAt: null }])], day)).toMatchObject({ status: 'partial',
    reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', lastComplete: full.knowledgeCutoff })
})

it('requires a later complete replacement for every atom and never skips an intervening partial', () => {
  const first = claim('2026-10-26T16:00:00.000Z', '2026-10-27T04:00:00.000Z', {
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  const partial = claim('2026-10-26T16:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    read: 'partial', observedAt: '2026-10-29T00:00:00.000Z',
    knowledgeCutoff: '2026-10-30T00:00:00.000Z', gaps: [{ code: 'incomplete' }],
  })
  const second = claim('2026-10-27T04:00:00.000Z', '2026-10-27T16:00:00.000Z', {
    observedAt: '2026-10-30T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  })
  expect(coverageForDay([source('first', [first]), source('partial', [partial]),
    source('second', [second])], day)).toMatchObject({ status: 'partial', lastComplete: null })
  const replacement = { ...first, observedAt: '2026-10-30T00:00:00.000Z' }
  expect(coverageForDay([source('first', [first]), source('partial', [partial]),
    source('second', [second]), source('replacement', [replacement])], day).status).toBe('complete')
})
