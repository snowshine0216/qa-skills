// Blame parsing, blamed changes and the delivery-blame row (SPEC-feature-delivery § 15.4, § 15.5). Pure.
// GraphQL shapes follow the real answers of 2026-11-26 (server#14314 → server#12835).
import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { blameRanges, blameRow, changesOf, commitInfos, linesByOid, mergeChanges, MAX_CHANGES } from '../../../lib/readers/delivery/blame.mjs'

const A = 'b7dbd5c6c9c082789ac6abed8d4665baf5c0b872'
const B = '41b0f775444dd692a83859e3637a90ef64067569'
const C = 'caf2edf381c80c15c24069453b5a2c176576695e'
const blameValue = (ranges) => ({ data: { repository: { object: { blame: { ranges } } } } })
const range = (start, end, oid) => ({ startingLine: start, endingLine: end, commit: { oid } })
const pr = (number, title, baseRefName = 'm2021', state = 'MERGED') => ({ number, title, state, baseRefName })
const commit = (oid, committedDate, messageHeadline, prs) => ({ oid, committedDate, messageHeadline, associatedPullRequests: { nodes: prs } })

describe('blameRanges and linesByOid', () => {
  it('ranges → the blamed lines counted per commit', () => {
    const ranges = blameRanges(blameValue([range(1, 2, B), range(1037, 1109, A), range(1110, 1200, C)]))
    expect(ranges).toEqual([{ start: 1, end: 2, oid: B }, { start: 1037, end: 1109, oid: A }, { start: 1110, end: 1200, oid: C }])
    expect([...linesByOid(ranges, [2, 1094, 1095, 5000])]).toEqual([[B, 1], [A, 2]])
  })

  it('a malformed answer → null (no file at that commit, or a changed shape)', () => {
    expect(blameRanges({ data: { repository: { object: null } } })).toBeNull()
    expect(blameRanges({ data: { repository: { object: { blame: { ranges: [{ startingLine: 'x' }] } } } } })).toBeNull()
  })
})

describe('commitInfos and changesOf', () => {
  const value = { data: { repository: {
    c0: commit(A, '2026-07-03T03:05:01Z', 'BCFR-3422; Dashboard Enhancements (#12835)', [pr(12835, 'BCFR-3422; Dashboard Enhancements')]),
    c1: commit(B, '2019-07-19T11:01:54Z', 'US170975;[AMSelector]modify issues', []),
    c2: commit(C, '2026-08-01T00:00:00Z', 'merge', [pr(77, 'BCIN-1; backport', 'm2020'), pr(78, 'BCIN-2; main fix', 'm2021'), pr(79, 'open', 'm2021', 'OPEN')]),
  } } }

  it('each commit with its merged PRs; a missing alias is left out', () => {
    const infos = commitInfos(value, [A, B, C, 'f'.repeat(40)])
    expect(infos.get(A)).toEqual({ committedAt: '2026-07-03T03:05:01Z', headline: 'BCFR-3422; Dashboard Enhancements (#12835)', prs: [{ number: 12835, title: 'BCFR-3422; Dashboard Enhancements', baseRefName: 'm2021' }] })
    expect(infos.get(C).prs.map((p) => p.number)).toEqual([77, 78])
    expect(infos.has('f'.repeat(40))).toBe(false)
  })

  it('changes per PR (the fix base branch preferred); a commit without a PR keeps its headline; most lines first', () => {
    const infos = commitInfos(value, [A, B, C])
    const counts = new Map([[A, 1], [B, 3], [C, 2]])
    expect(changesOf({ repo: 'mstr-kiai/server', baseRef: 'm2021', counts, infos })).toEqual([
      { repo: 'mstr-kiai/server', number: null, commit: B, committedAt: '2019-07-19T11:01:54Z', title: 'US170975;[AMSelector]modify issues', keys: [], lines: 3 },
      { repo: 'mstr-kiai/server', number: 78, commit: C, committedAt: '2026-08-01T00:00:00Z', title: 'BCIN-2; main fix', keys: ['BCIN-2'], lines: 2 },
      { repo: 'mstr-kiai/server', number: 12835, commit: A, committedAt: '2026-07-03T03:05:01Z', title: 'BCFR-3422; Dashboard Enhancements', keys: ['BCFR-3422'], lines: 1 },
    ])
  })

  it('a preferred PR whose title has no key (a back-merge) gives way to another merged PR, then the headline', () => {
    const backMerge = { data: { repository: { c0: commit(A, '2026-08-01T00:00:00Z', 'BCIN-9; original (#5)', [pr(6, 'Merge m2021 into m2020', 'm2020'), pr(5, 'BCIN-9; original', 'm2021')]) } } }
    expect(changesOf({ repo: 'o/r', baseRef: 'm2020', counts: new Map([[A, 1]]), infos: commitInfos(backMerge, [A]) })).toMatchObject([{ number: 5, title: 'BCIN-9; original', keys: ['BCIN-9'] }])
    const headlineOnly = { data: { repository: { c0: commit(A, '2026-08-01T00:00:00Z', 'BCIN-8; direct push', [pr(6, 'Merge m2021 into m2020', 'm2020')]) } } }
    expect(changesOf({ repo: 'o/r', baseRef: 'm2020', counts: new Map([[A, 1]]), infos: commitInfos(headlineOnly, [A]) })).toMatchObject([{ number: 6, title: 'BCIN-8; direct push', keys: ['BCIN-8'] }])
  })

  it('a commit the lookup did not return is still counted, with no title or keys', () => {
    expect(changesOf({ repo: 'o/r', baseRef: 'main', counts: new Map([[A, 4]]), infos: new Map() })).toEqual([
      { repo: 'o/r', number: null, commit: A, committedAt: null, title: null, keys: [], lines: 4 },
    ])
  })
})

describe('mergeChanges', () => {
  it('the same PR across fix PRs adds up; the latest commit date is kept', () => {
    const one = { repo: 'o/r', number: 5, commit: A, committedAt: '2026-01-01T00:00:00Z', title: 'BCIN-5; x', keys: ['BCIN-5'], lines: 2 }
    const two = { ...one, commit: B, committedAt: '2026-02-01T00:00:00Z', lines: 3 }
    const other = { repo: 'o/r', number: null, commit: C, committedAt: null, title: null, keys: [], lines: 4 }
    expect(mergeChanges([[one], [two, other]])).toEqual([
      { ...one, commit: A, committedAt: '2026-02-01T00:00:00Z', lines: 5 },
      other,
    ])
  })
})

describe('blameRow', () => {
  const fix = (changes, extra = {}) => ({ repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', mergedAt: '2026-10-10T13:34:03Z', base: A, files: 1, lines: 1, skipped: {}, changes, ...extra })
  const change = { repo: 'mstr-kiai/server', number: 12835, commit: A, committedAt: '2026-07-03T03:05:01Z', title: 'BCFR-3422; Dashboard Enhancements', keys: ['BCFR-3422'], lines: 1 }
  const input = (fixes) => ({ defect: { key: 'BCFR-6424', created: '2026-10-01T09:00:00.000-0400' }, release: '26.12', fixes, readAt: '2026-11-26T08:00:00.000Z' })

  it('a valid row: status blamed, the fix PRs without their changes, the merged changes', () => {
    const row = blameRow(input([fix([change])]))
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row).toMatchObject({ id: 'delivery-blame:26.12:BCFR-6424', lane: 'delivery-blame', date: '2026-10-01', project: 'BCFR' })
    expect(row.source).toMatchObject({ kind: 'delivery-github@26.12', ref: 'github-blame:BCFR-6424' })
    expect(row.facts).toEqual({
      defectKey: 'BCFR-6424', release: '26.12', status: 'blamed',
      fixPrs: [{ repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', mergedAt: '2026-10-10T13:34:03Z', base: A, files: 1, lines: 1, skipped: {} }],
      blamed: [change], blamedMore: 0,
    })
  })

  it('no fix PR → no-fix-pr; fix PRs with no line to blame → no-lines', () => {
    expect(blameRow(input([])).facts.status).toBe('no-fix-pr')
    expect(blameRow(input([fix([], { files: 0, lines: 0, skipped: { test: 2 } })])).facts.status).toBe('no-lines')
  })

  it('at most MAX_CHANGES changes are kept; the rest are counted', () => {
    const many = Array.from({ length: MAX_CHANGES + 3 }, (_, i) => ({ ...change, number: 100 + i, lines: 50 - i }))
    const facts = blameRow(input([fix(many)])).facts
    expect(facts.blamed).toHaveLength(MAX_CHANGES)
    expect(facts.blamedMore).toBe(3)
  })

  it('the same input gives the same digest (a cached re-read writes no revision); other facts another', () => {
    expect(blameRow(input([fix([change])])).source.hash).toBe(blameRow({ ...input([fix([change])]), readAt: '2026-12-01T00:00:00.000Z' }).source.hash)
    expect(blameRow(input([fix([{ ...change, lines: 2 }])])).source.hash).not.toBe(blameRow(input([fix([change])])).source.hash)
  })
})
