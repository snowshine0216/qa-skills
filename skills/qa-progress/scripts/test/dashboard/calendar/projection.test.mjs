import { expect, it } from 'vitest'
import * as query from '../../../lib/dashboard/query.mjs'

const included = { state: 'included', reason: 'Authoritative identity and time are recorded.' }
const record = (id, eventTime, effectiveValue) => ({
  id,
  key: id.toUpperCase(),
  stream: 'rtt',
  kind: 'verification',
  eventTime,
  effectiveValue,
  eligibility: eventTime ? included : { state: 'excluded', reason: 'No authoritative verification time is recorded.' },
})

const completeSource = {
  id: 'synthetic-complete-rtt',
  path: 'synthetic/coverage.json',
  sha256: 'a'.repeat(64),
  coverage: {
    schema: 'qa-progress-calendar-coverage/v1',
    claims: [{
      stream: 'rtt',
      populationKey: 'rtt-authoritative-verification-events',
      read: 'complete',
      historicalCoverage: 'complete',
      window: {
        start: '2026-10-26T16:00:00.000Z',
        end: '2026-10-28T16:00:00.000Z',
        bounds: '[start,end)',
        timeZone: 'Asia/Shanghai',
      },
      observedAt: '2026-10-29T00:00:00.000Z',
      knowledgeCutoff: '2026-10-29T00:00:00.000Z',
      proofRefs: [{ path: 'synthetic/proof.json', sha256: 'b'.repeat(64) }],
      gaps: [],
    }],
    diagnostics: [],
  },
}

const deepFreeze = value => {
  if (value == null || typeof value !== 'object') return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

it('keeps legacy records without proved site/event identity qualified across every selected day', () => {
  expect(query.projectCalendar).toBeTypeOf('function')
  const projection = query.projectCalendar({
    records: [
      record('pass', '2026-10-26T16:00:00.000Z', 'ai-verify-pass'),
      record('failed', '2026-10-27T10:00:00.000Z', 'ai-verify-failed'),
      record('outside', '2026-10-29T16:00:00.000Z', 'ai-verify-blocked'),
    ],
    sources: [completeSource],
    range: query.calendarRange('2026-10-27', '2026-10-29'),
  })

  expect(projection.mode).toBe('multi-day')
  expect(projection.days).toHaveLength(3)
  expect(projection.days[0]).toMatchObject({
    date: '2026-10-27',
    rtt: { status: 'partial', retainedCount: 0, numerator: 0, denominator: 0, rate: null,
      recordIds: [] },
  })
  expect(projection.days[1]).toMatchObject({
    date: '2026-10-28',
    rtt: { status: 'partial', retainedCount: 0, numerator: 0, denominator: 0,
      rate: null, reason: 'LATEST_VERIFICATION_UNPROVEN' },
  })
  expect(projection.days[2]).toMatchObject({
    date: '2026-10-29', rtt: { status: 'unknown', retainedCount: 0, rate: null },
  })
  expect(projection.untimed).toEqual([])
  expect(projection.areas).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'rtt', unit: 'qualifying issues in selected range' }),
    expect.objectContaining({ id: 'script-fix', status: 'supported', unit: 'job/build/TC outcomes' }),
    expect.objectContaining({ id: 'rca', status: 'supported' }),
    expect.objectContaining({ id: 'feature-testing', status: 'unavailable' }),
  ]))
})

it('keeps untimed verification evidence drillable and qualifies an otherwise complete total', () => {
  const projection = query.projectCalendar({
    records: [record('untimed', null, 'ai-verify-pass')],
    sources: [completeSource],
    range: query.calendarRange('2026-10-27', '2026-10-27'),
  })

  expect(projection.untimed.map(item => item.id)).toEqual(['untimed'])
  expect(projection.days[0].rtt).toMatchObject({
    status: 'partial', reason: 'UNTIMED_POPULATION_MEMBER', retainedCount: 0, rate: null,
  })
})

it('keeps timed legacy records drillable without accepting a declared eligibility flag as identity proof', () => {
  const missingIdentity = { ...record('missing-id', '2026-10-27T04:00:00.000Z', 'ai-verify-pass'),
    eligibility: { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING',
      reason: 'Immutable provider ID is not recorded.' } }
  const result = query.projectCalendar({
    records: [record('eligible', '2026-10-27T04:00:00.000Z', 'ai-verify-pass'), missingIdentity],
    sources: [completeSource], range: query.calendarRange('2026-10-27', '2026-10-27'),
  })

  expect(result.days[0].rtt).toMatchObject({ status: 'partial',
    reason: 'LATEST_VERIFICATION_UNPROVEN', retainedCount: 0, numerator: 0,
    denominator: 0, rate: null, recordIds: [] })
  expect(result.rtt.details.map(event => event.recordId)).toEqual(['eligible', 'missing-id'])
  expect(result.rtt.details.every(event => event.selection === 'identity-unproven')).toBe(true)
  expect(result.span.rtt).toMatchObject({ status: 'qualified', retainedCount: 0, rate: null })
  expect(result.areas.find(area => area.id === 'rtt')).toMatchObject({
    metric: 'Latest verification per issue in the selected range', unit: 'qualifying issues in selected range',
  })

  const outside = { ...missingIdentity, eventTime: '2026-10-28T04:00:00.000Z' }
  expect(query.projectCalendar({ records: [record('eligible', '2026-10-27T04:00:00.000Z',
    'ai-verify-pass'), outside], sources: [completeSource],
  range: query.calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt.status).toBe('partial')
})

it('cannot prove an unknown-identity legacy member outside solely from its declared time', () => {
  const outside = record('unknown-outside', '2026-10-28T04:00:00.000Z', null)
  const point = query.projectCalendar({ records: [outside], sources: [completeSource],
    range: query.calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(point).toMatchObject({ status: 'partial', reason: 'LATEST_VERIFICATION_UNPROVEN',
    denominator: 0, rate: null, recordIds: [], unresolved: [] })
})

it('overwrites supplied qualification while preserving frozen raw spoof fields', () => {
  const favorable = { schema: 'qa-progress-calendar-source-qualification/v1',
    metricId: 'rtt-outcomes', claims: [{ claimIndex: 0, state: 'complete-interval',
      reason: 'EXHAUSTIVE_INTERVAL_PROVEN' }], diagnostics: [] }
  const source = deepFreeze({ ...completeSource, qualification: favorable,
    envelope: { qualification: favorable }, coverage: { ...completeSource.coverage,
      claims: [{ ...completeSource.coverage.claims[0], gaps: '', qualification: favorable }] } })
  const inputs = { records: deepFreeze([]), sources: deepFreeze([source]),
    range: deepFreeze(query.calendarRange('2026-10-27', '2026-10-27')) }
  const before = JSON.stringify(inputs)
  const first = query.projectCalendar(inputs)
  const second = query.projectCalendar(inputs)

  expect(first).toEqual(second)
  expect(first.days[0].rtt.status).toBe('partial')
  expect(first.sources[0].qualification.claims[0]).toEqual({ claimIndex: 0,
    state: 'qualified', reason: 'COVERAGE_GAPS_INVALID' })
  expect(first.sources[0].envelope.qualification).toEqual(favorable)
  expect(first.sources[0].coverage.claims[0].qualification).toEqual(favorable)
  expect(JSON.stringify(inputs)).toBe(before)
})

it('treats raw retained stream summaries as non-authoritative for malformed coverage', () => {
  const featureOnly = { id: 'feature-only', envelope: { streams: ['feature-testing'] },
    coverage: { schema: 'unknown', claims: null } }
  const result = query.projectCalendar({ records: [], sources: [completeSource, featureOnly],
    range: query.calendarRange('2026-10-27', '2026-10-27') })
  expect(result.days[0].rtt).toMatchObject({ status: 'partial',
    reason: 'COVERAGE_INTERVAL_UNLOCATABLE' })
  expect(result.sources[1].qualification.diagnostics).toEqual([
    { code: 'COVERAGE_CONTAINER_INVALID' },
  ])
})


it('keeps query age unknown without a strict explicit clock and deterministic with the same retained input', () => {
  const source = { id: 'candidate-clock', path: 'snapshot.json', sha256: 'a'.repeat(64),
    envelope: { updatedAt: '2026-10-28T04:00:00Z', rcaEvidence: { kind: 'candidate-snapshot',
      queryFingerprint: 'clock-scope', selector: 'synthetic', window: null,
      coverage: { status: 'complete' }, priorSnapshots: [] } } }
  const input = deepFreeze({ records: [], sources: [source], range: query.calendarRange('2026-10-27', '2026-10-27') })
  const age = now => query.projectCalendar({ ...input, ...(now === undefined ? {} : { now }) }).rca.membership.scopes[0].lastCompleteAgeMs
  expect(age()).toBeNull()
  expect(age('2026-11-01')).toBeNull()
  expect(age('invalid')).toBeNull()
  expect(age('2026-11-01T04:00:00Z')).toBe(345600000)
  expect(query.projectCalendar(input)).toEqual(query.projectCalendar(input))
  expect(query.projectCalendar({ ...input, now: '2026-11-01T04:00:00Z' }))
    .toEqual(query.projectCalendar({ ...input, now: '2026-11-01T04:00:00Z' }))
})
