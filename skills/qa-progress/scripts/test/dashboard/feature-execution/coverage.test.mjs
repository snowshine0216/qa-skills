import { expect, test } from 'vitest'
import { projectFeatureRange } from '../../../lib/dashboard/feature-execution/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const range = calendarRange('2026-10-27', '2026-10-29')
const syntheticProof = date => ({ id: `synthetic-proof-${date}`, envelope: {}, coverage: { schema: 'qa-progress-calendar-coverage/v1', diagnostics: [], claims: [{
  stream: 'feature-testing', populationKey: 'feature-testing-execution-runs', read: 'complete', historicalCoverage: 'complete',
  window: calendarRange(date, date), observedAt: '2026-10-30T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z', gaps: [],
  proofRefs: [{ path: 'isolated-synthetic-exhaustive-proof.json', sha256: 'a'.repeat(64) }] }] } })
test('isolated synthetic exhaustive proofs represent zero only for every covered day; never production traversal completeness', () => {
  const partial = projectFeatureRange({ records: [], sources: [syntheticProof('2026-10-27')], range })
  expect(partial.days.map(day => day.recorded?.handled ?? null)).toEqual([0, null, null])
  expect(partial.days.map(day => day.status)).toEqual(['complete-empty', 'unknown', 'unknown'])
  expect(partial.span.completeTotal).toBeNull()
  const complete = projectFeatureRange({ records: [], sources: range.days.map(syntheticProof), range })
  expect(complete.span.completeTotal.handled).toBe(0)
  expect(complete.days.every(day => day.coverage.proof.length === 1)).toBe(true)
})
test('a bad current same-population claim cannot be filtered out to recover an old complete zero', () => {
  const good = syntheticProof('2026-10-27')
  const bad = syntheticProof('2026-10-27')
  bad.id = 'newer-incomplete-read'
  bad.coverage.claims[0] = { ...bad.coverage.claims[0], read: 'partial', observedAt: '2026-10-31T00:00:00Z', knowledgeCutoff: '2026-10-31T00:00:00Z' }
  const result = projectFeatureRange({ records: [], sources: [good, bad], range: calendarRange('2026-10-27', '2026-10-27') })
  expect(result.span.completeTotal).toBeNull()
  expect(result.days[0].coverage.status).not.toBe('complete')
})
