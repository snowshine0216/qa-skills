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
