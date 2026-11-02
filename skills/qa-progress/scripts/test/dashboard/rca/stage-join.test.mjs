import { expect, it } from 'vitest'
import { joinRcaStages } from '../../../lib/dashboard/rca/stage-join.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const ref = { path: 'native/events.json', sha256: 'a'.repeat(64) }
const range = calendarRange('2026-10-25', '2026-10-27')
const event = (nativeEventId, extra = {}) => ({ nativeEventId, revision: 1, provider: 'jira.example.test', issueId: '1', episodeId: 'episode-1',
  stage: 'posted', eventTime: '2026-10-24T16:00:00Z', observedAt: '2026-11-01T01:00:00Z', summary: 'Original posted summary',
  artifactId: 'comment-1', link: 'https://jira.example.test/browse/SYN-1', proofRef: ref, ...extra })
const proof = events => events.map(item => ({ nativeEventId: item.nativeEventId, revision: item.revision, reference: ref }))
it('counts native events on Shanghai boundaries, dedupes copies/revisions and retains genuine repeats/episodes after departure', () => {
  const a = event('post-1'), b = event('post-2', { episodeId: 'episode-2' }), end = event('end', { eventTime: range.end })
  const revised = event('post-1', { revision: 2, summary: 'Correct native revision' })
  const events = [a, a, revised, b, end]
  const result = joinRcaStages({ events, proofs: proof(events), range })
  expect(result.eligible.map(item => item.nativeEventId)).toEqual(['post-1', 'post-2'])
  expect(result.eligible[0].summary).toBe('Correct native revision')
  expect(result.eligible[0].link).toBe(a.link)
  expect(result.excluded).toContainEqual(expect.objectContaining({ nativeEventId: 'end', qualification: 'OUTSIDE_EVENT_RANGE' }))
})
it('does not infer linkage, clocks, preceding stages or proof from strings, keys, observation or URLs', () => {
  const events = [event('untimed', { eventTime: null }), event('date-only', { eventTime: '2026-10-25' }),
    event('orphan', { issueId: null, key: 'SYN-1' }), event('unproved'), event('approved', { stage: 'accepted' })]
  const result = joinRcaStages({ events, proofs: proof(events).filter(item => item.nativeEventId !== 'unproved'), range })
  expect(result.eligible).toEqual([])
  expect(Object.fromEntries(result.excluded.map(item => [item.nativeEventId, item.qualification]))).toEqual({ approved: 'STAGE_UNRECOGNIZED', 'date-only': 'EVENT_TIME_MISSING', orphan: 'ISSUE_LINKAGE_UNPROVEN', untimed: 'EVENT_TIME_MISSING', unproved: 'STAGE_PROOF_UNBOUND' })
  expect(result.excluded.find(item => item.nativeEventId === 'untimed')).toMatchObject({ summary: 'Original posted summary', artifactId: 'comment-1' })
})
it('equal native revisions with conflicting facts remain drillable and do not count', () => {
  const events = [event('conflict'), event('conflict', { stage: 'draft-approved' })]
  const result = joinRcaStages({ events, proofs: proof(events), range })
  expect(result.eligible).toEqual([])
  expect(result.excluded[0].qualification).toBe('NATIVE_REVISION_AMBIGUOUS')
})

it('retains every maximum-revision alternative with its own proof and clock qualification in either copy order', () => {
  const a = event('conflict'), b = event('conflict', { stage: 'draft-approved', eventTime: range.end }),
    old = event('conflict', { revision: 1, stage: 'knowledge-collected' })
  const events = [{ ...a, revision: 2 }, { ...b, revision: 2 }, old]
  const first = joinRcaStages({ events, proofs: proof(events), range })
  expect(first).toEqual(joinRcaStages({ events: [...events].reverse(), proofs: proof(events), range }))
  expect(first.eligible).toEqual([])
  expect(first.excluded[0].alternatives).toEqual(expect.arrayContaining([
    expect.objectContaining({ stage: 'posted', qualification: 'ELIGIBLE' }),
    expect.objectContaining({ stage: 'draft-approved', qualification: 'OUTSIDE_EVENT_RANGE' }),
  ]))
  expect(first.excluded[0].alternatives).toHaveLength(2)
  expect(first.excluded[0].copies).toHaveLength(3)
})

it('keeps provider-distinct native IDs separate while copies count once within each provider', () => {
  const a = event('same-native-id'), b = event('same-native-id', { provider: 'other.example.test', episodeId: 'episode-2' })
  const events = [a, a, b]
  const result = joinRcaStages({ events, proofs: proof(events), range })
  expect(result.eligible.map(item => item.provider).sort()).toEqual(['jira.example.test', 'other.example.test'])
  expect(result.excluded).toEqual([])
})

it('retains every unorderable meaning and only maximum valid meanings without a counted winner', () => {
  const unknown = event('mixed', { revision: null, stage: 'draft-approved', eventTime: range.end })
  const latest = event('mixed', { revision: 2 }), old = event('mixed', { stage: 'knowledge-collected' })
  const events = [old, latest, unknown, { ...unknown, summary: 'Another retained raw meaning' }, event('independent')]
  const result = joinRcaStages({ events, proofs: proof(events), range })
  expect(result).toEqual(joinRcaStages({ events: [...events].reverse(), proofs: proof(events), range }))
  expect(result.eligible.map(item => item.nativeEventId)).toEqual(['independent'])
  expect(result.excluded[0].qualification).toBe('NATIVE_EVENT_IDENTITY_MISSING')
  expect(result.excluded[0].copies).toEqual(expect.arrayContaining(events.slice(0, 4)))
  expect(result.excluded[0].alternatives).toHaveLength(3)
  expect(result.excluded[0].alternatives).toEqual(expect.arrayContaining([
    expect.objectContaining({ stage: 'draft-approved', revision: null, eventTime: range.end, qualification: 'NATIVE_EVENT_IDENTITY_MISSING' }),
    expect.objectContaining({ stage: 'posted', revision: 2, qualification: 'ELIGIBLE' }),
  ]))
  expect(result.excluded[0].alternatives.some(item => item.stage === 'knowledge-collected')).toBe(false)
})
it.each([null, 0, 1.5, Number.MAX_SAFE_INTEGER + 1])('never promotes unusable revision %s through a valid equivalent copy', revision => {
  const events = [event('same'), event('same', { revision })]
  const result = joinRcaStages({ events, proofs: proof(events), range })
  expect(result.eligible).toEqual([])
  expect(result.excluded[0].alternatives).toHaveLength(2)
  expect(result.excluded[0].copies).toHaveLength(2)
})

it.each([{ nativeEventId: null }, { provider: null }, { nativeEventId: '', provider: '' }, { provider: ' ' }])(
  'requires proved native identity before superseding lower positive revisions: %j', identity => {
    const events = [event('same', identity), event('same', { ...identity, revision: 2, stage: 'draft-approved',
      summary: 'Own draft summary', artifactId: 'draft-2', eventTime: range.end })]
    const result = joinRcaStages({ events, proofs: proof(events), range })
    expect(result).toEqual(joinRcaStages({ events: [...events].reverse(), proofs: proof(events), range }))
    expect(result.eligible).toEqual([])
    expect(result.excluded).toHaveLength(1)
    expect(result.excluded[0].copies).toEqual(expect.arrayContaining(events))
    expect(result.excluded[0].alternatives).toHaveLength(2)
    for (const original of events) expect(result.excluded[0].alternatives).toContainEqual({ ...original,
      qualification: !original.nativeEventId ? 'NATIVE_EVENT_IDENTITY_MISSING' : 'ISSUE_LINKAGE_UNPROVEN' })
  })
