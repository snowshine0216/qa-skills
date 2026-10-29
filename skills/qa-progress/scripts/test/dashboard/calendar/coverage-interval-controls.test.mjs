import { expect, it } from 'vitest'
import { coverageForDay } from '../../../lib/dashboard/calendar/coverage.mjs'

const D = { start: Date.parse('2026-10-26T16:00:00.000Z'), end: Date.parse('2026-10-27T16:00:00.000Z') }
const start = '2026-10-26T16:00:00.000Z', middle = '2026-10-27T04:00:00.000Z'
const end = '2026-10-27T16:00:00.000Z', O1 = '2026-10-28T00:00:00.000Z'
const O2 = '2026-10-28T01:00:00.000Z', O3 = '2026-10-28T02:00:00.000Z'
const K = '2026-10-29T00:00:00.000Z', K2 = '2026-10-30T00:00:00.000Z'

const claim = (a = start, b = end, changes = {}) => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: a, end: b, bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: O1, knowledgeCutoff: K,
  proofRefs: [{ path: 'synthetic/a.json', sha256: 'a'.repeat(64) }], gaps: [], ...changes,
})
const partial = (a, b, changes = {}) => claim(a, b, { read: 'partial',
  historicalCoverage: 'partial', gaps: [{ code: 'incomplete' }], ...changes })
const source = (id, claims) => ({ id, coverage: {
  schema: 'qa-progress-calendar-coverage/v1', claims: Array.isArray(claims) ? claims : [claims], diagnostics: [],
} })
const result = (...sources) => coverageForDay(sources, D)
const permutations = values => [values, [...values].reverse()]

const controls = [
  ['I01', 'whole proof plus newer half remains complete', () => {
    const values = [source('whole', claim()), source('half', claim(middle, end, { observedAt: O2 }))]
    for (const order of permutations(values)) expect(result(...order).status).toBe('complete')
  }],
  ['I02', 'adjacent distinct-observation fragments union', () => {
    const values = [source('first', claim(start, middle)), source('second', claim(middle, end, { observedAt: O2 }))]
    for (const order of permutations(values)) expect(result(...order).status).toBe('complete')
  }],
  ['I03', 'one millisecond hole remains partial', () => {
    expect(result(source('a', claim(start, middle)),
      source('b', claim('2026-10-27T04:00:00.001Z', end, { observedAt: O2 }))))
      .toMatchObject({ status: 'partial', reason: 'COVERAGE_INTERVAL_GAP' })
  }],
  ['I04', 'different actual cutoffs never union', () => {
    for (const observedAt of [O1, O2]) {
      const values = [source('a', claim(start, middle)),
        source('b', claim(middle, end, { observedAt, knowledgeCutoff: K2 }))]
      for (const order of permutations(values)) {
        expect(result(...order)).toMatchObject({ status: 'partial', reason: 'COVERAGE_INTERVAL_GAP' })
      }
    }
  }],
  ['I05', 'newer half at a different cutoff preserves historical whole proof', () => {
    expect(result(source('old', claim()), source('new', claim(middle, end,
      { observedAt: O2, knowledgeCutoff: K2 })))).toMatchObject({ status: 'partial', lastComplete: K })
  }],
  ['I06', 'newer partial overlap preserves historical whole proof', () => {
    for (const knowledgeCutoff of [K, K2]) {
      const values = [source('old', claim()), source('new', partial(middle, end,
        { observedAt: O2, knowledgeCutoff }))]
      for (const order of permutations(values)) expect(result(...order)).toMatchObject({
        status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: K,
      })
    }
  }],
  ['I07', 'adjacent and different-population partials do not revoke the day', () => {
    const adjacent = partial(end, '2026-10-28T04:00:00.000Z', { observedAt: O2 })
    const other = partial(start, end, { observedAt: O2, populationKey: 'rtt-current-pass-membership' })
    expect(result(source('old', claim()), source('adjacent', adjacent), source('other', other)).status).toBe('complete')
  }],
  ['I08', 'equal-clock complete and partial overlap is noncomplete', () => {
    expect(result(source('whole', claim()), source('partial', partial(middle, end))))
      .toMatchObject({ status: 'partial', lastComplete: null })
  }],
  ['I09', 'compatible same-clock proof combines immutable provenance', () => {
    const b = claim(middle, end, { proofRefs: [{ path: 'synthetic/b.json', sha256: 'b'.repeat(64) }] })
    const proof = result(source('a', claim(start, middle)), source('b', b))
    expect(proof).toMatchObject({ status: 'complete' })
    expect(proof.proof.map(item => item.sourceId)).toEqual(['a', 'b'])
  }],
  ['I10', 'independently sufficient cutoff wins without cutoff mixing', () => {
    const older = { knowledgeCutoff: K }
    const proof = result(source('whole', claim(start, end, { ...older })),
      source('a', claim(start, middle, { ...older, knowledgeCutoff: '2026-10-28T12:00:00.000Z' })),
      source('b', claim(middle, end, { ...older, knowledgeCutoff: '2026-10-28T12:00:00.000Z' })))
    expect(proof).toMatchObject({ status: 'complete' })
    expect([...new Set(proof.proof.map(item => item.knowledgeCutoff))]).toEqual([K])
  }],
  ['I11', 'unknown or date-only overlapping observation stays ambiguous', () => {
    for (const observedAt of [null, '2026-10-28']) {
      for (const competitor of [partial(middle, end, { observedAt }),
        claim(middle, end, { observedAt })]) {
        const values = [source('old', claim()), source('unknown', competitor)]
        for (const order of permutations(values)) expect(result(...order)).toMatchObject({
          status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', lastComplete: K,
        })
      }
      expect(result(source('unknown-alone', claim(start, end, { observedAt })))).toMatchObject({
        status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', lastComplete: null,
      })
    }
  }],
  ['I12', 'unknown clock disjoint or different population does not poison proof', () => {
    const disjoint = partial(end, '2026-10-28T04:00:00.000Z', { observedAt: null })
    const other = partial(start, end, { observedAt: null, populationKey: 'rtt-current-pass-membership' })
    expect(result(source('old', claim()), source('disjoint', disjoint), source('other', other)).status).toBe('complete')
  }],
  ['I13', 'later complete replacement restores every current atom', () => {
    const values = [claim(), partial(middle, end, { observedAt: O2 }), claim(middle, end, { observedAt: O3 })]
    expect(result(source('history', values)).status).toBe('complete')
  }],
  ['I14', 'historical prefix cannot skip an intervening partial', () => {
    const values = [claim(start, middle), partial(start, end, { observedAt: O2 }),
      claim(middle, end, { observedAt: O3 })]
    expect(result(source('history', values))).toMatchObject({ status: 'partial', lastComplete: null })
  }],
  ['I15', 'invalid proof qualifies while rejected import cannot revoke admitted proof', () => {
    const negatives = [
      claim(start, end, { observedAt: O2, knowledgeCutoff: null }),
      claim(start, end, { observedAt: O2, knowledgeCutoff: 'invalid' }),
      claim(start, end, { observedAt: O2,
        proofRefs: [{ path: 'bad.json', sha256: 'not-a-digest' }] }),
      claim(start, end, { observedAt: O2,
        sourceDefinition: { temporalCapability: 'unrecognized-exhaustive' } }),
    ]
    for (const [index, negative] of negatives.entries()) {
      expect(result(source('old', claim()), source(`invalid-${index}`, negative))).toMatchObject({
        status: 'partial', lastComplete: K,
      })
    }
    expect(result(source('current-state', claim(start, end, {
      populationKey: 'rtt-current-pass-membership',
    })))).toMatchObject({ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER' })
    expect(result(source('old', claim())).status).toBe('complete')
  }],
  ['I16', 'source and claim permutations have identical semantic proof', () => {
    const first = claim(start, middle)
    const second = claim(middle, end, { observedAt: O2 })
    const expected = result(source('combined', [first, second]), source('replay', first))
    const permuted = result(source('replay', first), source('combined', [second, first]))
    expect(permuted).toEqual(expected)
  }],
]

it.each(controls)('%s %s', (_id, _name, run) => run())
