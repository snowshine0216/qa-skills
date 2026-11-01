import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { projectRcaStages } from '../../../lib/dashboard/rca/stage-projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { syntheticStageSource } from './fixtures/stages.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const day = date => calendarRange(date, date)
const range = calendarRange('2026-10-25', '2026-10-27')
function sourceFor(alternatives, extra = []) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'rca-conflict-'))); roots.push(root)
  const original = syntheticStageSource(root), base = original.rcaStageEvidence.events[2]
  const events = [...alternatives.map(change => ({ ...base, ...change })), ...extra.map(change => ({ ...base, ...change }))]
  const bytes = JSON.stringify({ designation: original.rcaStageEvidence.designation, events: events.map(({ proofRef, ...facts }) => facts) })
  const reference = { path: 'synthetic/conflict.json', sha256: sha256(bytes) }
  writeFileSync(join(root, reference.path), bytes)
  return { id: original.id, ...reference, envelope: { ...original, ...reference, inputs: [reference],
    rcaStageEvidence: { ...original.rcaStageEvidence,
      events: events.map(event => ({ ...event, proofRef: event.proofRef === null ? null : reference })),
      proofs: events.map(event => ({ nativeEventId: event.nativeEventId, revision: event.revision, reference })),
      coverage: original.rcaStageEvidence.coverage.map(claim => ({ ...claim, proofRefs: [reference] })) } } }
}
function project(source, selected = range, reverse = false) {
  const events = source.envelope.rcaStageEvidence.events
  const input = reverse ? { ...source, envelope: { ...source.envelope,
    rcaStageEvidence: { ...source.envelope.rcaStageEvidence, events: [...events].reverse() } } } : source
  return projectRcaStages({ sources: [input], range: selected })
}
it('qualifies both conflicting populations, retains valid unrelated events and preserves unrelated complete-empty zeros', () => {
  const source = sourceFor([{}, { stage: 'draft-approved' }], [{ nativeEventId: 'valid-post' }])
  const result = project(source)
  expect(result).toEqual(project(source, range, true))
  expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': null, posted: null, 'knowledge-collected': 0 })
  expect(result.events.map(event => event.nativeEventId)).toEqual(['valid-post'])
  expect(result.metrics.posted.retainedCount).toBe(1)
  expect(project(source, day('2026-10-25')).populations).toEqual(result.populations)
  expect(project(source, day('2026-10-26')).populations.posted).toBe(0)
})
it('locates each competing meaning on its own day and ignores superseded revision stages', () => {
  const source = sourceFor([{ revision: 2 }, { revision: 2, stage: 'draft-approved', eventTime: '2026-10-26T01:00:00Z' },
    { revision: 1, stage: 'knowledge-collected', eventTime: null }])
  for (const reverse of [false, true]) {
    expect(project(source, day('2026-10-25'), reverse).populations).toEqual({ 'candidate-approved': 0, 'draft-approved': 0, posted: null, 'knowledge-collected': 0 })
    expect(project(source, day('2026-10-26'), reverse).populations).toEqual({ 'candidate-approved': 0, 'draft-approved': null, posted: 0, 'knowledge-collected': 0 })
    expect(Object.values(project(source, day('2026-10-27'), reverse).populations)).toEqual([0, 0, 0, 0])
  }
})
it.each([null, '2026-10-25', 'invalid', '2026-02-30T01:00:00Z'])('keeps a known-stage competing meaning with unusable time %s unresolved on every day', eventTime => {
  const source = sourceFor([{}, { stage: 'draft-approved', eventTime }])
  for (const date of ['2026-10-25', '2026-10-26', '2026-10-27']) {
    const result = project(source, day(date))
    expect(result).toEqual(project(source, day(date), true))
    expect(result.populations['draft-approved']).toBeNull()
    expect(result.populations.posted).toBe(date === '2026-10-25' ? null : 0)
  }
})
it.each([
  ['2026-10-24T15:59:59Z', 0], ['2026-10-24T16:00:00Z', null],
  ['2026-10-27T15:59:59Z', null], ['2026-10-27T16:00:00Z', 0],
])('uses strict inclusive/exclusive bounds for a proved competing clock %s', (eventTime, expected) => {
  const source = sourceFor([{ eventTime: '2026-10-28T01:00:00Z' }, { stage: 'draft-approved', eventTime }])
  for (const reverse of [false, true]) {
    const result = project(source, range, reverse)
    expect(result.populations.posted).toBe(0)
    expect(result.populations['draft-approved']).toBe(expected)
  }
})
it.each([{ proofRef: null }, { issueId: null }, { provider: '' }, { episodeId: null }])('does not use an unproved outside clock to establish absence: %j', missing => {
  const source = sourceFor([{}, { stage: 'draft-approved', eventTime: '2026-10-28T01:00:00Z', ...missing }])
  expect(project(source, day('2026-10-27')).populations['draft-approved']).toBeNull()
  expect(project(source, day('2026-10-27'))).toEqual(project(source, day('2026-10-27'), true))
})
it('retains unrecognized alternatives without mapping them onto other recognized populations', () => {
  const source = sourceFor([{}, { stage: 'accepted', eventTime: null }])
  expect(project(source).populations).toEqual({ 'candidate-approved': 0, 'draft-approved': 0, posted: null, 'knowledge-collected': 0 })
  expect(project(source).excluded).toEqual(expect.arrayContaining([
    expect.objectContaining({ qualification: 'NATIVE_REVISION_AMBIGUOUS' }),
  ]))
})

it('unions qualified stage meanings independently of source order and keeps each original proof reference', () => {
  const posted = sourceFor([{}]), draft = sourceFor([{ stage: 'draft-approved', eventTime: '2026-10-26T01:00:00Z' }])
  const first = projectRcaStages({ sources: [posted, draft], range })
  expect(first).toEqual(projectRcaStages({ sources: [draft, posted], range }))
  expect(first.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': null, posted: null, 'knowledge-collected': 0 })
  expect(first.excluded[0].alternatives.map(meaning => meaning.proofRef.sha256).sort())
    .toEqual([posted.sha256, draft.sha256].sort())
})
it('retains valid contributors while newer coverage qualifies their own stage and preserves other true zeros', () => {
  const source = sourceFor([{}]), claims = source.envelope.rcaStageEvidence.coverage
  source.envelope.rcaStageEvidence.coverage = [...claims, { ...claims.find(c => c.stage === 'posted'),
    read: 'partial', observedAt: '2026-11-03T01:00:00Z' }]
  const result = project(source)
  expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': 0, posted: null, 'knowledge-collected': 0 })
  expect(result.metrics.posted.retainedCount).toBe(1)
  expect(result.events[0].nativeEventId).toBe('synthetic-event-2')
  expect(result.metrics.posted.coverage.days[0].lastComplete).toBe('2026-11-01T01:00:00Z')
})

it.each([null, 'missing'])('qualifies both all-unorderable populations across every day and span, including identity %s', identity => {
  const fields = identity === 'missing' ? { nativeEventId: null } : {}
  const source = sourceFor([{ revision: null, ...fields }, { revision: null, stage: 'draft-approved', ...fields }])
  const expected = { 'candidate-approved': 0, 'draft-approved': null, posted: null, 'knowledge-collected': 0 }
  for (const selected of [range, ...range.days.map(day)]) {
    const result = project(source, selected)
    expect(result).toEqual(project(source, selected, true))
    expect(result.populations).toEqual(expected)
    expect(result.events).toEqual([])
    expect(result.excluded[0].alternatives).toHaveLength(2)
    expect(result.excluded[0].copies).toHaveLength(2)
  }
})
it('keeps unknown revision clocks conservative while localizing valid alternatives and retaining independent contributors', () => {
  const source = sourceFor([{ revision: 2 }, { revision: null, stage: 'draft-approved', eventTime: range.end },
    { revision: 1, stage: 'knowledge-collected', eventTime: null }], [{ nativeEventId: 'independent' }])
  for (const selected of [range, ...range.days.map(day)]) {
    const result = project(source, selected)
    expect(result).toEqual(project(source, selected, true))
    expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': null,
      posted: selected === range || selected.days[0] === '2026-10-25' ? null : 0, 'knowledge-collected': 0 })
    expect(result.metrics.posted.retainedCount).toBe(selected === range || selected.days[0] === '2026-10-25' ? 1 : 0)
    expect(result.events.every(event => event.nativeEventId === 'independent')).toBe(true)
    expect(result.excluded.find(event => event.nativeEventId === 'synthetic-event-2').copies).toHaveLength(3)
  }
})

it.each([{ nativeEventId: null }, { provider: null }])('cannot prove supersession or absence before native identity: %j', identity => {
  const source = sourceFor([{ ...identity, revision: 1, eventTime: '2026-10-24T01:00:00Z' },
    { ...identity, revision: 2, stage: 'draft-approved', eventTime: '2026-10-28T01:00:00Z' }],
  [{ nativeEventId: 'independent' }])
  for (const selected of [range, ...range.days.map(day)]) {
    const result = project(source, selected)
    expect(result).toEqual(project(source, selected, true))
    expect(result.populations).toEqual({ 'candidate-approved': 0, 'draft-approved': null, posted: null, 'knowledge-collected': 0 })
    const unresolved = result.excluded.find(event => event.alternatives)
    expect(unresolved.alternatives).toHaveLength(2)
    expect(unresolved.copies).toHaveLength(2)
    expect(result.events.every(event => event.nativeEventId === 'independent')).toBe(true)
    expect(result.metrics.posted.retainedCount).toBe(selected === range || selected.days[0] === '2026-10-25' ? 1 : 0)
  }
})
