import { expect, it } from 'vitest'
import { projectRcaStages } from '../../../lib/dashboard/rca/stage-projection.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const stages = ['candidate-approved', 'draft-approved', 'posted', 'knowledge-collected']
const dates = ['2026-10-25', '2026-10-26', '2026-10-27']
const range = calendarRange(dates[0], dates[2])
const day = date => calendarRange(date, date)
const reference = { path: 'synthetic/native.json', sha256: 'a'.repeat(64) }
const full = () => stages.map(stage => ({ stage, population: 'rca-stage-events/v1', read: 'complete',
  historicalCoverage: 'complete', observedAt: '2026-11-01T01:00:00Z', knowledgeCutoff: '2026-11-01T01:00:00Z',
  gaps: [], window: range, proofRefs: [reference] }))
function source(claims, events = [], id = 'bounded-synthetic-source') {
  return { id, envelope: { type: 'rca-native-stage-fixture', inputs: [reference], rcaStageEvidence: {
    designation: 'Synthetic native-stage consumer fixture; no production authority', coverage: claims, events,
    proofs: events.map(event => ({ nativeEventId: event.nativeEventId, revision: event.revision, reference })) } } }
}
const project = (claims, selected = range) => projectRcaStages({ sources: [source(claims)], range: selected })
it.each([
  ['early observation', () => full().map(c => ({ ...c, observedAt: range.start, knowledgeCutoff: range.start })), null],
  ['newer partial', () => [...full(), ...full().map(c => ({ ...c, read: 'partial', observedAt: '2026-11-02T01:00:00Z', knowledgeCutoff: '2026-11-02T01:00:00Z' }))], null],
  ['explicit gaps', () => full().map(c => ({ ...c, gaps: [{ code: 'history-truncated' }] })), null],
  ['three coherent daily claims', () => full().flatMap(c => dates.map(date => ({ ...c, window: day(date) }))), 0],
])('qualifies %s consistently at actual stage and calendar day/span seams', (name, claims, expected) => {
  const input = claims(), sources = [source(input)]
  expect(Object.values(project(input).populations)).toEqual(stages.map(() => expected))
  const calendar = projectCalendar({ records: [], sources, range })
  expect(Object.values(calendar.rca.stages.populations)).toEqual(stages.map(() => expected))
  expect(calendar.days.map(point => Object.values(point.rca.populations))).toEqual(dates.map(() => stages.map(() => expected)))
})
it.each([
  ['missing cutoff', { knowledgeCutoff: undefined }], ['missing gaps', { gaps: undefined }],
  ['cutoff before observation', { knowledgeCutoff: '2026-10-31T01:00:00Z' }],
  ['unknown gap', { gaps: ['unknown'] }], ['date-only observation', { observedAt: '2026-11-01' }],
  ['missing observation', { observedAt: undefined }], ['submillisecond observation', { observedAt: '2026-11-01T01:00:00.0001Z' }],
  ['malformed proof', { proofRefs: [{ path: 'native', sha256: 'bad' }] }],
  ['unbound proof', { proofRefs: [{ path: 'another.json', sha256: 'b'.repeat(64) }] }],
])('does not infer missing or invalid %s from envelope, events or another claim', (name, change) => {
  const claims = full().map(c => ({ ...c, ...change })), result = project(claims)
  expect(Object.values(result.populations)).toEqual(stages.map(() => null))
  for (const metric of Object.values(result.metrics)) {
    expect(metric.coverage.days.every(point => point.diagnostics.some(d => d.qualification.state === 'qualified'))).toBe(true)
    expect(metric.coverage.action).toContain('proof')
  }
})
it('retains comparable last complete cutoff and evidence-relative age under newer partial, equal and unknown observations', () => {
  const older = full(), partial = full().map(c => ({ ...c, read: 'partial', observedAt: '2026-11-03T01:00:00Z' }))
  const result = project([...older, ...partial], day(dates[0]))
  expect(result).toEqual(project([...partial, ...older], day(dates[0])))
  expect(result.metrics.posted.coverage.lastComplete).toBe('2026-11-01T01:00:00Z')
  expect(result.metrics.posted.coverage.lastCompleteAge).toEqual({ referenceObservedAt: '2026-11-03T01:00:00Z', days: 2 })
  for (const observedAt of ['2026-11-01T01:00:00Z', null, '2026-11-03']) {
    expect(project([...older, ...partial.map(c => ({ ...c, observedAt }))]).populations.posted).toBeNull()
  }
  const stale = partial.map(c => ({ ...c, observedAt: '2026-10-30T01:00:00Z' }))
  expect(project([...stale, ...older]).populations.posted).toBe(0)
})
it.each([
  ['adjacent', 0, null, 0], ['one millisecond hole', 1, null, null],
  ['different cutoff', 0, { knowledgeCutoff: '2026-11-02T01:00:00Z' }, null],
  ['different stage', 0, { stage: 'draft-approved' }, null],
])('unions %s fragments only with exact population and coherent daily cutoff', (name, delay, change, expected) => {
  const first = { ...full()[2], window: { ...day(dates[0]), end: '2026-10-25T04:00:00Z' } }
  const second = { ...full()[2], ...change, window: { ...day(dates[0]), start: delay ? '2026-10-25T04:00:00.001Z' : first.window.end } }
  const claims = [first, second, first]
  expect(project(claims, day(dates[0])).populations.posted).toBe(expected)
  expect(project(claims, day(dates[0]))).toEqual(project([...claims].reverse(), day(dates[0])))
})
it('qualifies only posted middle-day overlap and preserves independently complete days with their own cutoffs', () => {
  const claims = full().flatMap(c => dates.map((date, index) => ({ ...c, window: day(date),
    knowledgeCutoff: `2026-11-0${index + 1}T01:00:00Z` })))
  expect(Object.values(project(claims).populations)).toEqual([0, 0, 0, 0])
  const partial = { ...full()[2], read: 'partial', observedAt: '2026-11-04T01:00:00Z', window: day(dates[1]) }
  const input = [...claims, partial], result = project(input)
  expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': 0, posted: null, 'knowledge-collected': 0 })
  expect(dates.map(date => project(input, day(date)).populations.posted)).toEqual([0, null, 0])
  expect(result).toEqual(project([...input].reverse()))
  const sources = [source(claims), source([partial], [], 'second')]
  expect(projectRcaStages({ sources, range })).toEqual(projectRcaStages({ sources: [...sources].reverse(), range }))
})
it('keeps malformed potential stage claims conservative without letting wrong-population or generic coverage establish authority', () => {
  const bad = { ...full()[2], stage: undefined }
  expect(Object.values(project([...full(), bad]).populations)).toEqual([null, null, null, null])
  expect(Object.values(project([...full(), { ...bad, population: 'other-population' }]).populations)).toEqual([0, 0, 0, 0])
  expect(project([{ ...full()[2], population: 'rca-stage-events/v1:posted' }]).populations.posted).toBeNull()
  const publicSource = { ...source(full()), envelope: { type: 'rca-candidates' }, coverage: source(full()).envelope.rcaStageEvidence.coverage }
  expect(projectRcaStages({ sources: [publicSource], range }).status).toBe('unavailable')
})
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
it('preserves frozen originals and counts native span events directly with start included and end excluded', () => {
  const event = { nativeEventId: 'one', revision: 1, provider: 'synthetic.example', issueId: '1', episodeId: 'e',
    stage: 'posted', eventTime: range.start, observedAt: '2099-01-01T00:00:00Z', proofRef: reference }
  const sources = freeze([source(full(), [event, event, { ...event, nativeEventId: 'two' },
    { ...event, nativeEventId: 'end', eventTime: range.end }])])
  const before = JSON.stringify(sources), first = projectRcaStages({ sources, range })
  expect(first.populations.posted).toBe(2)
  expect(first.metrics.posted.retainedCount).toBe(2)
  expect(projectRcaStages({ sources, range })).toEqual(first)
  expect(JSON.stringify(sources)).toBe(before)
})
it.each([undefined, null, '', '   '])('keeps an unidentifiable latest population %j as a blocker only for its possible stage', population => {
  const latest = { ...full()[2], population, observedAt: '2026-11-03T01:00:00Z', knowledgeCutoff: '2026-11-03T01:00:00Z' }
  const result = project([...full(), latest])
  expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': 0, posted: null, 'knowledge-collected': 0 })
  expect(result).toEqual(project([latest, ...full()]))
  expect(result.metrics.posted.coverage.days[0].lastComplete).toBe('2026-11-01T01:00:00Z')
})
