import { describe, expect, it } from 'vitest'
import { buildResult } from '../../lib/metrics/result.mjs'

const rateEntry = { id: 'x.rate', kind: 'rate', stage: 1, requiredSources: ['a'], optionalSources: ['b'] }
const countEntry = { ...rateEntry, id: 'x.count', kind: 'count' }
const ok = new Map([['a', { status: 'ok' }], ['b', { status: 'ok' }]])
const units = (...hits) => hits.map((hit) => ({ hit, corrected: false }))

describe('buildResult state precedence (SPEC-ledger-core state rules)', () => {
  it('1. a later-stage metric is later-stage even with data', () => {
    const result = buildResult({ ...rateEntry, stage: 4 }, units(true), { sources: ok })
    expect(result).toMatchObject({ state: 'later-stage', reason: 'STAGE_4', value: null })
  })

  it('1. Stage 3 is built (SPEC-stage-3): a stage-3 metric is computed', () => {
    expect(buildResult({ ...rateEntry, stage: 3 }, units(true), { sources: ok })).toMatchObject({ state: 'ok', k: 1, n: 1 })
  })

  it('2. a required source never collected is an error, not 0', () => {
    const result = buildResult(rateEntry, units(true), { sources: new Map([['b', { status: 'ok' }]]) })
    expect(result).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:a', value: null })
  })

  it('2. a required source that failed with no usable units is an error', () => {
    const result = buildResult(rateEntry, [], { sources: new Map([['a', { status: 'failed' }], ['b', { status: 'ok' }]]) })
    expect(result).toMatchObject({ state: 'error', reason: 'SOURCE_FAILED:a' })
  })

  it('3. n = 0 for a rate is unavailable', () => {
    expect(buildResult(rateEntry, units(null, null), { sources: ok })).toMatchObject({ state: 'unavailable', k: 0, n: 0, pending: 2, value: null, ci: null })
  })

  it('4. a partial required source, a missing optional source or quarantine makes it partial', () => {
    expect(buildResult(rateEntry, units(true), { sources: new Map([['a', { status: 'partial' }], ['b', { status: 'ok' }]]) })).toMatchObject({ state: 'partial', reasons: ['SOURCE_PARTIAL:a'] })
    expect(buildResult(rateEntry, units(true), { sources: new Map([['a', { status: 'ok' }]]) })).toMatchObject({ state: 'partial', reasons: ['OPTIONAL_SOURCE_NOT_COLLECTED:b'] })
    expect(buildResult(rateEntry, units(true), { sources: ok, quarantinedInScope: 2 })).toMatchObject({ state: 'partial', reasons: ['QUARANTINED:2'] })
  })

  it('5. otherwise ok, with k over settled units, pending separate and a Wilson CI', () => {
    const result = buildResult(rateEntry, units(true, true, false, null), { sources: ok })
    expect(result).toMatchObject({ state: 'ok', kind: 'rate', k: 2, n: 3, pending: 1, reasons: [] })
    expect(result.value).toBeCloseTo(2 / 3, 10)
    expect(result.ci.lower).toBeGreaterThan(0)
    expect(result.ci.upper).toBeLessThan(1)
  })

  it('counts corrected units', () => {
    const result = buildResult(rateEntry, [{ hit: true, corrected: true }, { hit: false, corrected: false }], { sources: ok })
    expect(result.corrected).toBe(1)
  })

  it('a count metric reports count and treats 0 with healthy sources as a real 0', () => {
    expect(buildResult(countEntry, units(true, null, false), { sources: ok })).toMatchObject({ state: 'ok', kind: 'count', count: 3 })
    expect(buildResult(countEntry, [], { sources: ok })).toMatchObject({ state: 'ok', count: 0 })
  })

  it('never returns value 0 for a non-ok, non-partial state', () => {
    const states = [
      buildResult({ ...rateEntry, stage: 4 }, units(false), { sources: ok }),
      buildResult(rateEntry, units(false), { sources: new Map() }),
      buildResult(rateEntry, [], { sources: ok }),
    ]
    states.forEach((r) => expect(r.value).toBeNull())
  })
})
