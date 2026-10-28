import { expect, it } from 'vitest'
import { sourceQualification } from '../../../lib/dashboard/calendar/source-qualification.mjs'

const claim = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}

const source = coverage => ({ id: 'source', coverage })

it('aligns a fresh qualification entry to each retained raw claim index', () => {
  const malformed = { ...claim, gaps: '', qualification: { state: 'complete-interval' } }
  const coverage = Object.freeze({ schema: 'qa-progress-calendar-coverage/v1',
    claims: Object.freeze([Object.freeze(malformed), null]), diagnostics: Object.freeze([]),
    qualification: { state: 'complete-interval' } })
  const before = JSON.stringify(coverage)
  expect(sourceQualification(source(coverage))).toEqual({
    schema: 'qa-progress-calendar-source-qualification/v1', metricId: 'rtt-outcomes',
    diagnostics: [], claims: [
      { claimIndex: 0, state: 'qualified', reason: 'COVERAGE_GAPS_INVALID' },
      { claimIndex: 1, state: 'qualified', reason: 'COVERAGE_CLAIM_INVALID' },
    ],
  })
  expect(JSON.stringify(coverage)).toBe(before)
})

it.each([
  ['malformed coverage', null, 'COVERAGE_CONTAINER_INVALID'],
  ['unknown schema', { schema: 'unknown', claims: [] }, 'COVERAGE_CONTAINER_INVALID'],
  ['malformed claims', { schema: 'qa-progress-calendar-coverage/v1', claims: {} },
    'COVERAGE_CLAIMS_INVALID'],
])('distinguishes %s from a legitimate empty claim set', (_name, coverage, code) => {
  expect(sourceQualification(source(coverage))).toMatchObject({ diagnostics: [{ code }], claims: [] })
  expect(sourceQualification(source({ schema: 'qa-progress-calendar-coverage/v1',
    claims: [], diagnostics: [] }))).toMatchObject({ diagnostics: [], claims: [] })
})
