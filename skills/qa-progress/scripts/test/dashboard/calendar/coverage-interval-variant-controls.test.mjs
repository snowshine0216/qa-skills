import { expect, it } from 'vitest'
import { coverageForDay } from '../../../lib/dashboard/calendar/coverage.mjs'

const day = { start: Date.parse('2026-10-26T16:00:00.000Z'),
  end: Date.parse('2026-10-27T16:00:00.000Z') }
const start = '2026-10-26T16:00:00.000Z', middle = '2026-10-27T04:00:00.000Z'
const end = '2026-10-27T16:00:00.000Z', O1 = '2026-10-28T00:00:00.000Z'
const O2 = '2026-10-28T01:00:00.000Z', K = '2026-10-29T00:00:00.000Z'
const K2 = '2026-10-30T00:00:00.000Z'

const claim = (a = start, b = end, changes = {}) => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: a, end: b, bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: O1, knowledgeCutoff: K,
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [], ...changes,
})
const partial = changes => claim(middle, end, { read: 'partial', historicalCoverage: 'partial',
  gaps: [{ code: 'incomplete' }], ...changes })
const source = (id, value) => ({ id, coverage: {
  schema: 'qa-progress-calendar-coverage/v1', claims: [value], diagnostics: [],
} })
const projected = sources => coverageForDay(sources, day)
const ordered = (values, order) => order === 'forward' ? values : [...values].reverse()

it.each([
  ['same-observation', 'forward', O1], ['same-observation', 'reverse', O1],
  ['distinct-observation', 'forward', O2], ['distinct-observation', 'reverse', O2],
])('[I04 variant] %s different-cutoff fragments in %s order remain separate',
  (_clock, order, observedAt) => {
    const sources = ordered([source('a', claim(start, middle)),
      source('b', claim(middle, end, { observedAt, knowledgeCutoff: K2 }))], order)
    expect(projected(sources)).toMatchObject({ status: 'partial', reason: 'COVERAGE_INTERVAL_GAP' })
  })

it.each([
  ['same-cutoff', 'forward', K], ['same-cutoff', 'reverse', K],
  ['different-cutoff', 'forward', K2], ['different-cutoff', 'reverse', K2],
])('[I06 variant] newer partial with %s in %s order retains old whole proof',
  (_cutoffKind, order, knowledgeCutoff) => {
    const sources = ordered([source('old', claim()),
      source('new', partial({ observedAt: O2, knowledgeCutoff }))], order)
    expect(projected(sources)).toMatchObject({
      status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', lastComplete: K,
    })
  })

const observationCases = [
  ['null', null], ['date-only', '2026-10-28'],
]
const stateCases = [
  ['partial', value => partial({ observedAt: value })],
  ['complete', value => claim(middle, end, { observedAt: value })],
]
const I11 = observationCases.flatMap(([clock, observedAt]) => stateCases.flatMap(([state, create]) =>
  ['forward', 'reverse'].map(order => [clock, state, order, observedAt, create])))

it.each(I11)('[I11 variant] %s %s competitor in %s order stays ambiguous',
  (_clock, _state, order, observedAt, create) => {
    const sources = ordered([source('old', claim()), source('unknown', create(observedAt))], order)
    expect(projected(sources)).toMatchObject({
      status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', lastComplete: K,
    })
  })

const I11Alone = observationCases.flatMap(([clock, observedAt]) => stateCases
  .map(([state, create]) => [clock, state, observedAt, create]))

it.each(I11Alone)('[I11 variant] %s %s claim alone cannot prove coverage',
  (_clock, _state, observedAt, create) => {
    expect(projected([source('unknown', create(observedAt))])).toMatchObject({
      status: 'partial', reason: 'COVERAGE_OBSERVATION_AMBIGUOUS', lastComplete: null,
    })
  })

it.each([
  ['missing-cutoff', claim(start, end, { observedAt: O2, knowledgeCutoff: null })],
  ['invalid-cutoff', claim(start, end, { observedAt: O2, knowledgeCutoff: 'invalid' })],
  ['invalid-proof', claim(start, end, { observedAt: O2,
    proofRefs: [{ path: 'bad.json', sha256: 'not-a-digest' }] })],
  ['unrecognized-capability', claim(start, end, { observedAt: O2,
    sourceDefinition: { temporalCapability: 'unrecognized-exhaustive' } })],
])('[I15 variant] %s cannot grant current completeness', (_name, negative) => {
  expect(projected([source('old', claim()), source('negative', negative)])).toMatchObject({
    status: 'partial', lastComplete: K,
  })
})

it('[I15 variant] current-state selector cannot prove the full population', () => {
  expect(projected([source('current-state', claim(start, end, {
    populationKey: 'rtt-current-pass-membership',
  }))])).toMatchObject({ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER' })
})
