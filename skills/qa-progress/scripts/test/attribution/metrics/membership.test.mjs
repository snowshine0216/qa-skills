import { expect, test } from 'vitest'
import { qualifyAttributionMembership } from '../../../lib/attribution/metrics/membership.mjs'
import { definitionsFor } from '../../../lib/sources/definitions.mjs'
const at = '2026-10-27T02:00:00Z', later = '2026-10-28T02:00:00Z'
const row = { identity: '["site","1"]', provider: 'site', issueId: '1', key: 'BCIN-1', observedAt: at,
  involved: true, discovered: true, escaped: true }
const projection = { rows: [row], gaps: [], total: 1, escaped: 1, status: 'complete' }
function frame(observedAt, listed) {
  return { nativeBinding: true, acquisition: { provider: 'site', definitions: definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }]),
    sourceReader: { root: '/injected/owned', id: 'native/v1', approvedReviewer: 'owner' } },
    source: { id: observedAt, path: `capture/${observedAt}`, sha256: 'a'.repeat(64) }, observedAt,
    issues: listed ? [row] : [], reads: ['ai-labels','ai-label-candidates'].map((sourceId, index) => ({ sourceId, status: 'complete',
      issueIds: listed && !index ? ['1'] : [], pages: [{ index: 0, issueCount: Number(listed && !index), terminal: true, responseDigest: 'a'.repeat(64) }] })) }
}
const project = (frames, cutoff = later) => qualifyAttributionMembership(projection, frames, cutoff)
test('strict cutoff, reversed arrival/enumeration, replay, relisting and intervening departure are deterministic', () => {
  const first = frame(at, true), gone = frame(later, false), relisted = frame('2026-10-29T02:00:00Z', true)
  expect(project([gone, first], '2026-10-28T01:59:59Z').rows[0].currentMembership.state).toBe('listed')
  const result = project([gone, first])
  expect(result).toMatchObject({ total: 1, escaped: 1, status: 'partial', rows: [{ currentMembership: { state: 'gone' } }] })
  expect(project([first, gone, gone]).gaps).toHaveLength(1)
  const reversed = structuredClone(gone); reversed.acquisition.definitions.reverse(); reversed.reads.reverse()
  expect(project([reversed, first]).rows[0].currentMembership.state).toBe('gone')
  expect(project([gone, relisted, first], relisted.observedAt).rows[0].currentMembership).toMatchObject({ state: 'listed', history: expect.any(Array) })
  expect(result.gaps[0]).toMatchObject({ key: 'BCIN-1', impact: { total: 1, discovered: 1, escaped: 1 } })
})
test('partial/failed/missing/duplicate/malformed reads, missing scope, foreign query/provider/reader and equal-clock disagreements cannot prove absence', () => {
  const mutations = [
    x => { x.reads[0].status = 'partial' }, x => { x.reads[1].status = 'failed' },
    x => { x.reads.pop() }, x => { x.reads.push(structuredClone(x.reads[0])) },
    x => { x.reads[0].pages = [] }, x => { x.reads[0].pages[0].terminal = false },
    x => { x.reads[0].pages[0].issueCount = 2 },
    x => { x.reads[0].issueIds = ['2']; x.reads[0].pages[0].issueCount = 1 },
    x => { x.reads[0].issueIds = [null] }, x => { x.nativeBinding = false },
    x => { delete x.acquisition }, x => { delete x.acquisition.sourceReader.root },
    x => { x.acquisition.provider = 'other' }, x => { x.acquisition.sourceReader.id = 'other' },
    x => { x.acquisition.sourceReader.approvedReviewer = 'other' },
    ...['query','parameterVersion','fields','selection'].map(key => x => { x.acquisition.definitions[0][key] = key === 'fields' ? ['changed'] : key === 'selection' ? { changed: true } : 'changed' }),
    x => { x.observedAt = null }
  ]
  for (const mutate of mutations) {
    const changed = frame(later, false); mutate(changed)
    expect(project([frame(at, true), changed])).toMatchObject({ total: 1, status: 'partial', rows: [{ currentMembership: { state: 'unknown' } }] })
  }
  expect(project([frame(at, true), frame(at, false)], at).rows[0].currentMembership.state).toBe('unknown')
  expect(project([frame(at, true), frame(later, true), frame(later, false)]).rows[0].currentMembership.state).toBe('unknown')
})

test('an empty metric window cannot certify source completeness from missing or malformed membership scope', () => {
  const invalid = frame(later, false); delete invalid.acquisition
  const empty = { ...projection, rows: [], total: 0, escaped: 0 }
  const result = qualifyAttributionMembership(empty, [invalid], later)
  expect(result).toMatchObject({ total: 0, status: 'unknown' })
  expect(result.gaps).toContainEqual(expect.objectContaining({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' }))
})

const empty = { ...projection, rows: [], total: 0, escaped: 0 }
const emptyProject = (frames, cutoff = later) => qualifyAttributionMembership(empty, frames, cutoff)
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
test.each([null, undefined, '', 'invalid', '2026-10-27', '2026-02-30T00:00:00Z', '2026-10-27T00:00:00'])('retained unknown observation %j qualifies empty in either arrival order without mutation', unknown => {
  const invalid = frame(unknown, false), known = frame(later, false)
  for (const frames of [[invalid, known], [known, invalid], [invalid]]) {
    const before = structuredClone(frames); freeze(frames)
    const result = emptyProject(frames)
    expect(result).toMatchObject({ status: 'unknown', total: 0 })
    expect(result.gaps).toContainEqual({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' })
    expect(frames).toEqual(before)
    expect(emptyProject(frames)).toEqual(result)
  }
})
test('known-only empty uses an inclusive cutoff and ignores valid future clocks even with malformed reads', () => {
  const future = frame(later, false); future.reads = null
  for (const frames of [[frame(at, false), future], [future, frame(at, false)]]) {
    for (const cutoff of [at, '2026-10-28T01:59:59.999Z']) expect(emptyProject(frames, cutoff)).toMatchObject({ status: 'complete', total: 0, gaps: [] })
    expect(emptyProject(frames, later).status).toBe('unknown')
  }
  expect(emptyProject([frame(later, false)], at).gaps).toEqual([])
  expect(emptyProject([frame(at, false), frame(later, false)], later)).toMatchObject({ status: 'complete', total: 0, gaps: [] })
})
test('empty cannot be certified by malformed reads, missing or conflicting scope, or equal-clock conflicting membership', () => {
  const mutations = [
    x => { x.reads = [] }, x => { x.reads[0].status = 'partial' }, x => { x.reads[0].status = 'failed' },
    x => { x.reads.pop() }, x => { x.reads.push(structuredClone(x.reads[0])) },
    x => { x.reads[0].pages = [] }, x => { x.reads[0].pages[0].terminal = false },
    x => { delete x.acquisition }, x => { x.nativeBinding = false },
    x => { x.acquisition.sourceReader.id = 'foreign' }, x => { x.acquisition.provider = 'foreign' }
  ]
  for (const mutate of mutations) {
    const changed = frame(later, false); mutate(changed)
    expect(emptyProject([frame(later, false), changed]).status).toBe('unknown')
  }
  expect(emptyProject([frame(later, false), frame(later, true)]).status).toBe('unknown')
})
