// I/O loop of the blame read (SPEC-feature-delivery § 15): customer defects → merged fix PRs → merge base, files,
// GraphQL blame, commits → delivery-blame rows. gh is the in-process fake (fakeGh.mjs), the pacer a fake clock.
// Shapes follow the 2026-11-26 spike: BCFR-6424's fix server#14314 changes a line server#12835 (BCFR-3422) wrote.
import { describe, expect, it } from 'vitest'
import { emptyBlameCache } from '../../../lib/readers/delivery/blameCache.mjs'
import { BLAME_CONCURRENCY, fixPrsOf, MAX_FIX_PRS, readReleaseBlame } from '../../../lib/readers/delivery/blameRead.mjs'
import { emptyCache } from '../../../lib/readers/delivery/prCache.mjs'
import { createPacer } from '../../../lib/readers/delivery/pacer.mjs'
import { fakeClock, fakeGh, ghWorld, isBlameCall, isSearch } from './fakeGh.mjs'

const READ_AT = '2026-11-26T08:00:00.000Z'
const CONFIG = { mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
const BASE = 'bac32c7f87fadcec6cb8c0c15c2c25e989d33957'
const HEAD = '1111111111111111111111111111111111111111'
const MB = '2222222222222222222222222222222222222222'
const A = 'b7dbd5c6c9c082789ac6abed8d4665baf5c0b872'
const PATH = 'Engine/SourceCode/MCE/MCEDataSetInfo.cpp'
const PATCH = '@@ -1091,7 +1091,7 @@\n a\n b\n c\n-old\n+new\n d\n e\n f'

const customer = (key, resolution, extra = {}) => ({
  id: `delivery-customer:26.12:${key}`, lane: 'delivery-customer',
  facts: { key, release: '26.12', created: '2026-10-01T09:00:00.000-0400', resolution, resolutiondate: resolution ? '2026-10-11T00:00:00.000+0000' : null, ...extra },
})
const hit = (repo, number, title, state = 'merged', closedAt = '2026-10-10T13:34:03Z') => ({
  repository: { nameWithOwner: repo }, number, title, author: { login: 'chanwang_mstr' }, state, createdAt: '2026-10-09T00:00:00Z', closedAt, labels: [], url: `https://github.com/${repo}/pull/${number}`,
})
const HITS = [
  hit('mstr-kiai/server', 14314, 'BCFR-6424; Fix Security filter applied without being resolved'),
  hit('mstr-kiai/server', 14300, 'BCFR-6424; first try', 'closed', '2026-10-09T10:00:00Z'),
  hit('mstr-kiai/web-dossier', 25400, 'BCFR-6424; automate the customer issue', 'merged', '2026-10-12T00:00:00Z'),
]
const BLAME = {
  prs: {
    'mstr-kiai/server#14314': { base: BASE, head: HEAD, ref: 'm2021', mergedAt: '2026-10-10T13:34:03Z', mergeBase: MB, files: [{ filename: PATH, status: 'modified', patch: PATCH }] },
    'mstr-kiai/web-dossier#25400': { base: BASE, head: HEAD.replace(/1/g, '3'), ref: 'm2021', mergedAt: '2026-10-12T00:00:00Z', mergeBase: MB, files: [{ filename: 'tests/wdio/specs/a.spec.js', status: 'modified', patch: PATCH }] },
  },
  ranges: { [`mstr-kiai/server@${MB}:${PATH}`]: [{ startingLine: 1037, endingLine: 1109, commit: { oid: A } }] },
  commits: { [A]: { oid: A, committedDate: '2026-07-03T03:05:01Z', messageHeadline: 'BCFR-3422; Dashboard Enhancements (#12835)', associatedPullRequests: { nodes: [{ number: 12835, title: 'BCFR-3422; Dashboard Enhancements', state: 'MERGED', baseRefName: 'm2021' }] } } },
}
const CUSTOMERS = [customer('BCFR-6424', 'Done'), customer('BCED-2', 'Done'), customer('BCDA-1', null), customer('BCIN-10864', 'Done')]

const read = ({ world = ghWorld({ hits: HITS, blame: BLAME }), calls = [], prCache = emptyCache(), blameCache = emptyBlameCache(), storedBlameRows = [], jiraComplete = true, concurrency, blamePace } = {}) => {
  const clock = fakeClock()
  return readReleaseBlame({
    ...(blamePace ? { blamePace } : {}),
    run: fakeGh(world, calls), pace: createPacer({ now: clock.now, sleep: clock.sleep }), customerRows: CUSTOMERS, familyDefectKeys: new Set(['BCIN-10864']),
    storedBlameRows, prCache, blameCache, config: CONFIG, release: '26.12', readAt: READ_AT, jiraComplete, ...(concurrency ? { concurrency } : {}),
  })
}
const byKey = (rows) => Object.fromEntries(rows.map((r) => [r.facts.defectKey, r.facts]))

describe('readReleaseBlame', () => {
  it('resolved customer defects that are not family defects; merged fix PRs blamed at their merge base', async () => {
    const calls = []
    const out = await read({ calls })
    expect(calls.filter(isSearch).map((a) => a[2])).toEqual(['BCED-2 OR BCFR-6424 in:title'])
    const facts = byKey(out.rows)
    expect(Object.keys(facts)).toEqual(['BCED-2', 'BCFR-6424'])
    expect(facts['BCED-2']).toMatchObject({ status: 'no-fix-pr', fixPrs: [], blamed: [] })
    expect(facts['BCFR-6424'].status).toBe('blamed')
    expect(facts['BCFR-6424'].fixPrs).toEqual([
      { repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', mergedAt: '2026-10-10T13:34:03Z', base: MB, files: 1, lines: 1, skipped: {} },
      { repo: 'mstr-kiai/web-dossier', number: 25400, url: 'https://github.com/mstr-kiai/web-dossier/pull/25400', mergedAt: '2026-10-12T00:00:00Z', base: MB, files: 0, lines: 0, skipped: { test: 1 } },
    ])
    expect(facts['BCFR-6424'].blamed).toEqual([{ repo: 'mstr-kiai/server', number: 12835, commit: A, committedAt: '2026-07-03T03:05:01Z', title: 'BCFR-3422; Dashboard Enhancements', keys: ['BCFR-3422'], lines: 1 }])
    expect(out.warnings).toEqual([])
    expect(out.notes).toMatchObject({ defects: 2, searches: 1, fixPrs: 2, fixPrsFromCache: 0, fixPrsFailed: 0, rows: 2, carried: 0 })
    expect(Object.keys(out.blameCache.prs).sort()).toEqual(['mstr-kiai/server#14314', 'mstr-kiai/web-dossier#25400'])
    expect(Object.keys(out.prCache.keys).sort()).toEqual(['BCED-2', 'BCFR-6424'])
  })

  it('a second read with both caches makes no gh call and writes the same rows', async () => {
    const first = await read()
    const calls = []
    const again = await read({ calls, prCache: first.prCache, blameCache: first.blameCache })
    expect(calls).toEqual([])
    expect(again.rows.map((r) => r.source.hash)).toEqual(first.rows.map((r) => r.source.hash))
  })

  it('a 5xx on the fix PR: one warning, the defect keeps its stored row, the PR is not cached, the next PR is still read', async () => {
    const stored = (await read()).rows.find((r) => r.facts.defectKey === 'BCFR-6424')
    const world = ghWorld({ hits: HITS, blame: { ...BLAME, fail: ['mstr-kiai/server#14314'] } })
    const out = await read({ world, storedBlameRows: [{ ...stored, revision: 3 }] })
    expect(out.warnings).toEqual([{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed: 1, fixPrsFailed: 1, error: 'HTTP 502: Bad Gateway' }])
    expect(byKey(out.rows)['BCFR-6424']).toEqual(stored.facts)
    expect(out.rows.find((r) => r.facts.defectKey === 'BCFR-6424').revision).toBeUndefined()
    expect(Object.keys(out.blameCache.prs)).toEqual(['mstr-kiai/web-dossier#25400'])
    expect(out.notes).toMatchObject({ fixPrsFailed: 1, fixPrsNotRead: 0, carried: 1 })
  })

  it('a rate limit stops the read: the PRs not started yet are counted as not read', async () => {
    const calls = []
    const world = ghWorld({ hits: HITS, blame: { ...BLAME, fail: ['mstr-kiai/server#14314'], failWith: 'HTTP 403: You have exceeded a secondary rate limit.' } })
    const out = await read({ world, calls })
    expect(calls.filter(isBlameCall).map((a) => a[1])).toEqual(['repos/mstr-kiai/server/pulls/14314'])
    expect(out.notes).toMatchObject({ fixPrs: 2, fixPrsFailed: 1, fixPrsNotRead: 1 })
    expect(out.warnings).toEqual([{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed: 1, fixPrsFailed: 1, fixPrsNotRead: 1, error: 'HTTP 403: You have exceeded a secondary rate limit.' }])
  })

  it('a blame that times out twice (502 / 504: a file too big for GitHub to blame in time) is left out as blame-timeout', async () => {
    const calls = []
    const world = ghWorld({ hits: HITS, blame: { ...BLAME, fail: [`mstr-kiai/server@${MB}:${PATH}`], failWith: 'gh: HTTP 504' } })
    const out = await read({ world, calls })
    expect(calls.filter((a) => a[1] === 'graphql')).toHaveLength(2)
    expect(byKey(out.rows)['BCFR-6424']).toMatchObject({ status: 'no-lines' })
    expect(byKey(out.rows)['BCFR-6424'].fixPrs[0].skipped).toEqual({ 'blame-timeout': 1 })
    expect(out.warnings).toEqual([])
    expect(Object.keys(out.blameCache.prs)).toHaveLength(2)
  })

  it('a file GitHub cannot blame is left out (not-blamed); the PR is still cached', async () => {
    const world = ghWorld({ hits: HITS, blame: { ...BLAME, ranges: {} } })
    const out = await read({ world })
    expect(byKey(out.rows)['BCFR-6424']).toMatchObject({ status: 'no-lines' })
    expect(byKey(out.rows)['BCFR-6424'].fixPrs[0]).toMatchObject({ files: 0, lines: 0, skipped: { 'not-blamed': 1 } })
    expect(out.warnings).toEqual([])
    expect(Object.keys(out.blameCache.prs)).toHaveLength(2)
  })

  it('a failed search: one warning, every defect it did not reach keeps its stored row', async () => {
    const stored = (await read()).rows
    const out = await read({ world: ghWorld({ hits: HITS, blame: BLAME, failAt: 1 }), storedBlameRows: stored })
    expect(out.warnings).toEqual([{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed: 2, fixPrsFailed: 0, error: expect.stringContaining('rate limit') }])
    expect(out.rows.map((r) => r.facts)).toEqual(stored.map((r) => r.facts))
  })

  it('every GraphQL call waits for the blame pacer first (T8: GitHub\'s secondary limit counts blame CPU time)', async () => {
    const calls = []
    const order = []
    const world = ghWorld({ hits: HITS, blame: BLAME })
    const run = fakeGh(world, calls)
    const clock = fakeClock()
    await readReleaseBlame({
      run: async (args) => { order.push(args[1] === 'graphql' ? 'graphql' : args[0]); return run(args) },
      pace: createPacer({ now: clock.now, sleep: clock.sleep }), blamePace: async () => { order.push('pace') },
      customerRows: CUSTOMERS, familyDefectKeys: new Set(['BCIN-10864']), prCache: emptyCache(), blameCache: emptyBlameCache(), config: CONFIG, release: '26.12', readAt: READ_AT,
    })
    const graphql = order.flatMap((x, i) => (x === 'graphql' ? [order[i - 1]] : []))
    expect(graphql).toEqual(['pace', 'pace'])
  })

  it('one fix PR at a time by default: never two fix PR reads in flight', async () => {
    expect(BLAME_CONCURRENCY).toBe(1)
    const world = ghWorld({ hits: HITS, blame: BLAME })
    const inner = fakeGh(world)
    const state = { inFlight: 0, max: 0 }
    const run = async (args) => {
      const isPrGet = args[0] === 'api' && /pulls\/\d+$/.test(args[1] ?? '')
      if (isPrGet) { state.inFlight += 1; state.max = Math.max(state.max, state.inFlight) }
      try { return await inner(args) } finally { if (isPrGet) { await Promise.resolve(); state.inFlight -= 1 } }
    }
    const clock = fakeClock()
    await readReleaseBlame({ run, pace: createPacer({ now: clock.now, sleep: clock.sleep }), customerRows: CUSTOMERS, familyDefectKeys: new Set(), prCache: emptyCache(), blameCache: emptyBlameCache(), config: CONFIG, release: '26.12', readAt: READ_AT })
    expect(state.max).toBe(1)
  })

  it('a failed search never rebuilds a row from an unsettled cache entry: warning, stored row kept (review H1)', async () => {
    const stored = (await read()).rows
    // searched before the resolution, so not settled: it must be searched again, and the search fails.
    const unsettled = { version: 1, keys: { 'BCFR-6424': { searchedAt: '2026-10-01T00:00:00.000Z', prs: [] }, 'BCED-2': { searchedAt: '2026-10-01T00:00:00.000Z', prs: [] } } }
    const out = await read({ world: ghWorld({ hits: HITS, blame: BLAME, failAt: 1 }), prCache: unsettled, storedBlameRows: stored })
    expect(out.warnings).toMatchObject([{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed: 2 }])
    expect(out.rows.map((r) => r.facts)).toEqual(stored.map((r) => r.facts))
  })

  it('a plain 403 on one fix PR costs only that PR; the next one is still read', async () => {
    const calls = []
    const world = ghWorld({ hits: HITS, blame: { ...BLAME, fail: ['mstr-kiai/server#14314'], failWith: 'HTTP 403: Resource not accessible by integration' } })
    const out = await read({ world, calls })
    expect(calls.filter(isBlameCall).map((a) => a[1])).toContain('repos/mstr-kiai/web-dossier/pulls/25400')
    expect(out.notes).toMatchObject({ fixPrsFailed: 1, fixPrsNotRead: 0 })
  })

  it('carry: a partial Jira read keeps a stored row it did not cover; a complete one lets it retire; another release is never carried', async () => {
    const other = { ...(await read()).rows[0], id: 'delivery-blame:26.12:BCX-1', facts: { ...(await read()).rows[0].facts, defectKey: 'BCX-1' } }
    const otherRelease = { ...other, id: 'delivery-blame:27.1:BCX-2', facts: { ...other.facts, defectKey: 'BCX-2', release: '27.1' } }
    const partial = await read({ storedBlameRows: [other, otherRelease], jiraComplete: false })
    expect(partial.rows.map((r) => r.facts.defectKey)).toEqual(['BCED-2', 'BCFR-6424', 'BCX-1'])
    const complete = await read({ storedBlameRows: [other, otherRelease], jiraComplete: true })
    expect(complete.rows.map((r) => r.facts.defectKey)).toEqual(['BCED-2', 'BCFR-6424'])
  })

  it('fixPrsOf: merged PRs only, oldest merge first (ties by ref), at most MAX_FIX_PRS', () => {
    const pr = (number, closedAt, state = 'merged') => ({ repo: 'o/r', number, closedAt, state })
    const prs = [pr(9, '2026-10-09T00:00:00Z'), pr(1, '2026-10-01T00:00:00Z'), pr(3, '2026-10-03T00:00:00Z'), pr(2, '2026-10-03T00:00:00Z'), pr(5, '2026-10-05T00:00:00Z'), pr(7, '2026-10-07T00:00:00Z'), pr(4, '2026-10-02T00:00:00Z', 'closed')]
    expect(MAX_FIX_PRS).toBe(5)
    expect(fixPrsOf(prs).map((p) => p.number)).toEqual([1, 2, 3, 5, 7])
  })

  it('no customer defect to blame: no gh call and no row', async () => {
    const calls = []
    const clock = fakeClock()
    const out = await readReleaseBlame({ run: fakeGh(ghWorld(), calls), pace: createPacer({ now: clock.now, sleep: clock.sleep }), customerRows: [customer('X-1', null)], familyDefectKeys: new Set(), storedBlameRows: [], prCache: emptyCache(), blameCache: emptyBlameCache(), config: CONFIG, release: '26.12', readAt: READ_AT })
    expect(calls).toEqual([])
    expect(out.rows).toEqual([])
  })
})
