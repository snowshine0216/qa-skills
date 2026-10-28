import { expect, it } from 'vitest'
import { qualifyCoverageClaim } from '../../../lib/dashboard/calendar/coverage-proof.mjs'

const expected = { stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  sourceId: 'retained-source' }
const complete = {
  stream: expected.stream, populationKey: expected.populationKey,
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}

it('qualifies the complete declared interval without mutating frozen evidence', () => {
  const claim = Object.freeze({ ...complete, window: Object.freeze({ ...complete.window }),
    proofRefs: Object.freeze(complete.proofRefs.map(Object.freeze)), gaps: Object.freeze([]) })
  const before = JSON.stringify(claim)
  expect(qualifyCoverageClaim(claim, expected)).toEqual({
    state: 'complete-interval', reason: 'EXHAUSTIVE_INTERVAL_PROVEN',
  })
  expect(JSON.stringify(claim)).toBe(before)
})

it.each([
  ['null claim', null, 'COVERAGE_CLAIM_INVALID'],
  ['wrong stream', { ...complete, stream: 'feature-testing' }, 'COVERAGE_STREAM_MISMATCH'],
  ['unknown population', { ...complete, populationKey: null }, 'COVERAGE_POPULATION_MISMATCH'],
  ['missing source identity', complete, 'SOURCE_IDENTITY_INVALID', { ...expected, sourceId: '' }],
  ['source capability', { ...complete, sourceDefinition: {} }, 'SOURCE_CAPABILITY_UNPROVEN'],
  ['failed read', { ...complete, read: 'failed' }, 'COVERAGE_INCOMPLETE'],
  ['invalid interval', { ...complete, window: null }, 'COVERAGE_INTERVAL_INVALID'],
  ['date-only clock', { ...complete, observedAt: '2026-10-28' }, 'COVERAGE_CLOCK_INVALID'],
  ['null proof', { ...complete, proofRefs: [null] }, 'COVERAGE_PROOF_REFS_INVALID'],
  ['string gaps', { ...complete, gaps: '' }, 'COVERAGE_GAPS_INVALID'],
  ['object gaps', { ...complete, gaps: { length: 0 } }, 'COVERAGE_GAPS_INVALID'],
  ['reported gap', { ...complete, gaps: [{ code: 'missing' }] }, 'COVERAGE_GAPS_PRESENT'],
])('returns an explicit reason for %s', (_name, claim, reason, context = expected) => {
  expect(qualifyCoverageClaim(claim, context)).toEqual({ state: 'qualified', reason })
})
