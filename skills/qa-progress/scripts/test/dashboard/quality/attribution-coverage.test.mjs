import { afterEach, expect, test } from 'vitest'
import { attributionCoverage } from '../../../lib/dashboard/quality/attribution-coverage.mjs'
import { attributionNative, observedAt, cutoff } from './fixtures/attribution.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const frame = source => ({ ...source.envelope.attributionEvidence,
  nativeBinding: true, source: { id: source.id, path: source.path, sha256: source.sha256 } })
test('ties, replay and genuinely later comparable coverage obey scope and chronology', async () => {
  const f = await attributionNative(cleanup), first = frame(await f.capture())
  const partial = { ...first, status: 'partial', gaps: [{ code: 'ATTRIBUTION_HISTORY_MISSING', key: 'history' }],
    source: { ...first.source, id: 'partial', sha256: 'partial' } }
  const tied = attributionCoverage([first, partial], cutoff)
  expect(tied).toEqual(attributionCoverage([partial, first], cutoff))
  expect(tied).toMatchObject({ status: 'partial' })
  expect(attributionCoverage([first, first], cutoff)).toEqual(attributionCoverage([first], cutoff))
  const later = { ...first, observedAt: cutoff }
  expect(attributionCoverage([partial, later], cutoff)).toMatchObject({ status: 'complete', gaps: [] })
  expect(attributionCoverage([partial, later], observedAt).status).toBe('partial')
})
test('a later foreign provider/query/reader/owner cannot cure another scope or attach its gap to an issue', async () => {
  const f = await attributionNative(cleanup), base = frame(await f.capture())
  const partial = { ...base, status: 'partial', gaps: [{ code: 'ATTRIBUTION_HISTORY_MISSING', key: 'qp-lost' }] }
  const variants = [
    { ...base.acquisition, provider: 'foreign' },
    { ...base.acquisition, definitions: base.acquisition.definitions.map(d => ({ ...d, query: d.query + ' ORDER BY key' })) },
    ...['id', 'root', 'approvedReviewer'].map(field => ({ ...base.acquisition,
      sourceReader: { ...base.acquisition.sourceReader, [field]: 'foreign' } })),
  ]
  for (const acquisition of variants) {
    const result = attributionCoverage([partial, { ...base, acquisition, observedAt: cutoff }], cutoff)
    expect(result).toMatchObject({ status: 'partial' })
    expect(result.scopes).toHaveLength(2)
    expect(result.gaps[0].scope).toContain('r7-native')
    expect(result.gaps[0]).not.toHaveProperty('impact')
  }
})
test('unknown scope/time and unexplained/source partials remain conservative; current read stays independent', async () => {
  const f = await attributionNative(cleanup), base = frame(await f.capture())
  for (const change of [{ acquisition: null }, { nativeBinding: false }, { observedAt: null }, { status: 'partial', gaps: [] },
    { status: 'partial', gaps: [{ code: 'ATTRIBUTION_SOURCE_PARTIAL' }] }]) {
    expect(attributionCoverage([{ ...base, ...change }], cutoff).status).toBe('partial')
  }
  const rejected = { code: 'ATTRIBUTION_ANSWER_UNPROVEN', recordedAt: cutoff }
  for (const recordedAt of [null, 'bad-clock', observedAt]) {
    expect(attributionCoverage([{ ...base, status: 'partial', gaps: [{ ...rejected, recordedAt }] }], observedAt).status).toBe('partial')
  }
  expect(attributionCoverage([{ ...base, status: 'partial', gaps: [rejected] }], observedAt).status).toBe('complete')
  expect(attributionCoverage([base], observedAt, { state: 'failed', readAt: cutoff }).status).toBe('complete')
  expect(attributionCoverage([base], cutoff, { state: 'failed', readAt: cutoff }).status).toBe('partial')
})
