// I/O loop of the delivery PR read (SPEC-feature-delivery §3, §4, plan D7) over the golden BCIN-6386 case
// (frozen 2026-11-24): gh is the in-process fake (fakeGh.mjs), the pacer a fake clock. Never throws.
import { beforeAll, describe, expect, it } from 'vitest'
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { readRelease } from '../../../lib/readers/delivery/featuresRead.mjs'
import { emptyCache } from '../../../lib/readers/delivery/prCache.mjs'
import { createPacer } from '../../../lib/readers/delivery/pacer.mjs'
import { readReleasePrs } from '../../../lib/readers/delivery/prsRead.mjs'
import { defectWorld, fakeRun } from './fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld, isSearch } from './fakeGh.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const CONFIG = { mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
let DEFECTS

beforeAll(async () => {
  const client = createInvoker({ scriptPath: 'unused', run: fakeRun(defectWorld()) })
  const out = await readRelease(client.invoke, { release: '26.12', owners: ['5c6689ca27daf22edc5dc5be'], readAt: READ_AT, tested: new Set() })
  DEFECTS = out.rows.filter((r) => r.lane === 'delivery-defect' && r.facts.featureKey === 'BCIN-6386')
})

const read = ({ world = ghWorld(), calls = [], cache = emptyCache(), storedPrRows = [], jiraComplete = true, defects = DEFECTS } = {}) => {
  const clock = fakeClock()
  return readReleasePrs({
    run: fakeGh(world, calls), pace: createPacer({ now: clock.now, sleep: clock.sleep }),
    defectRows: defects, storedPrRows, cache, config: CONFIG, release: '26.12', readAt: READ_AT, jiraComplete,
  })
}
const refs = (rows) => rows.map((r) => `${r.facts.repo.split('/')[1]}#${r.facts.number}:${r.facts.key}`).sort()

const GOLDEN = [
  'mojojs#10798:BCIN-10875', 'productstrings#17539:BCIN-10865', 'productstrings#17589:BCIN-10936',
  'react-report-editor#1898:BCIN-10870', 'react-report-editor#1899:BCIN-10864', 'react-report-editor#1900:BCIN-10867',
  'react-report-editor#1901:BCIN-10866', 'react-report-editor#1910:BCIN-10887', 'react-report-editor#1916:BCIN-10911',
  'react-report-editor#1927:BCIN-10935', 'web-dossier#25611:BCIN-10868', 'workstation-homescreen-admin#939:BCIN-10865',
  'workstation-homescreen-admin#944:BCIN-10936',
]

describe('readReleasePrs: golden BCIN-6386', () => {
  it('14 defect keys in 3 searches of at most 5 keys → 13 PR rows (the BCIN-108640 near miss dropped), no warning', async () => {
    const calls = []
    const out = await read({ calls })
    const searches = calls.filter(isSearch)
    expect(searches).toHaveLength(3)
    expect(searches.map((args) => args[2].replace(' in:title', '').split(' OR ').length)).toEqual([5, 5, 4])
    expect(refs(out.rows)).toEqual(GOLDEN)
    expect(out.warnings).toEqual([])
    expect(out.quarantine).toEqual([])
    expect(out.notes).toEqual({ searches: 3, keysSearched: 14, keysFromCache: 0, keysNotSearched: 0, prRows: 13, carried: 0, commentsRead: 6, commentsFailed: 0 })
  })

  it('T5: after the searches, the 6 closed MOSS PRs get their comments read once; only they carry a closeComment', async () => {
    const calls = []
    const out = await read({ calls })
    expect(calls.slice(0, 3).every(isSearch)).toBe(true)
    expect(calls.slice(3).map((a) => `${a[4].split('/')[1]}#${a[2]}`).sort()).toEqual([
      'react-report-editor#1898', 'react-report-editor#1900', 'react-report-editor#1916', 'web-dossier#25611',
      'workstation-homescreen-admin#939', 'workstation-homescreen-admin#944',
    ])
    const fact = (n) => out.rows.find((r) => r.facts.number === n).facts
    expect(fact(944).closeComment).toEqual({ author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'string will update automatically. close PR' })
    expect(fact(939).closeComment).toMatchObject({ author: 'kawang_mstr', body: 'Not valid. close' })
    expect(fact(1916).closeComment).toBeNull()
    expect(Object.hasOwn(fact(1899), 'closeComment')).toBe(false)
    expect(Object.hasOwn(fact(17539), 'closeComment')).toBe(false)
    expect(out.cache.keys['BCIN-10936'].prs.find((p) => p.number === 944).closeComment).toMatchObject({ author: 'enli_mstr' })
  })

  it('caches every searched key, with or without PRs', async () => {
    const out = await read()
    expect(Object.keys(out.cache.keys)).toHaveLength(14)
    expect(out.cache.keys['BCIN-10869']).toEqual({ searchedAt: READ_AT, prs: [] })
    expect(out.cache.keys['BCIN-10865'].prs.map((p) => p.number)).toEqual([17539, 939])
  })
})

describe('readReleasePrs: incremental (cache)', () => {
  it('a second read searches only the defects that are not settled: here 10935, whose cached MOSS PR is open', async () => {
    const first = await read()
    const calls = []
    const second = await read({ calls, cache: first.cache })
    expect(calls.map((args) => args[2])).toEqual(['BCIN-10935 in:title'])
    expect(refs(second.rows)).toEqual(GOLDEN)
    expect(second.rows).toEqual(first.rows)
    expect(second.notes).toMatchObject({ searches: 1, keysSearched: 1, keysFromCache: 13, prRows: 13 })
  })

  it('T5: a re-searched key keeps the comment its closed MOSS PR already has in the cache (no second read)', async () => {
    const first = await read()
    const reopened = DEFECTS.map((r) => (r.facts.key === 'BCIN-10936' ? { ...r, facts: { ...r.facts, resolution: null } } : r))
    const calls = []
    const second = await read({ calls, cache: first.cache, defects: reopened })
    expect(calls.every(isSearch)).toBe(true)
    expect(second.rows.find((r) => r.facts.number === 944).facts.closeComment).toMatchObject({ author: 'enli_mstr' })
    expect(second.notes).toMatchObject({ commentsRead: 0, commentsFailed: 0 })
  })

  it('T5: a failed comment read → closeComment null on the row, a warning, and it is read again next time', async () => {
    const failing = await read({ world: ghWorld({ commentsFail: ['mstr-kiai/workstation-homescreen-admin#944'] }) })
    expect(failing.rows.find((r) => r.facts.number === 944).facts.closeComment).toBeNull()
    expect(failing.warnings).toEqual([{ code: 'GITHUB_COMMENTS_FAILED', prs: 1, error: 'HTTP 502: Bad Gateway' }])
    expect(Object.hasOwn(failing.cache.keys['BCIN-10936'].prs.find((p) => p.number === 944), 'closeComment')).toBe(false)
    const calls = []
    const next = await read({ calls, cache: failing.cache })
    expect(calls.filter((a) => !isSearch(a)).map((a) => a[2])).toEqual(['944'])
    expect(next.rows.find((r) => r.facts.number === 944).facts.closeComment).toMatchObject({ author: 'enli_mstr' })
    expect(next.cache.keys['BCIN-10936'].prs.find((p) => p.number === 944).closeComment).toMatchObject({ author: 'enli_mstr' })
  })

  it('an unresolved defect is searched again even when its cached PRs are all closed', async () => {
    const first = await read()
    const reopened = DEFECTS.map((r) => (r.facts.key === 'BCIN-10864' ? { ...r, facts: { ...r.facts, resolution: null } } : r))
    const calls = []
    await read({ calls, cache: first.cache, defects: reopened })
    expect(calls.map((args) => args[2]).sort()).toEqual(['BCIN-10864 OR BCIN-10935 in:title'])
  })
})

// 100 near misses of BCIN-10864 (BCIN-108640…): the search hits GitHub's limit, so it may have dropped real PRs.
const nearMisses = () => Array.from({ length: 100 }, (_, i) => ({
  ...ghWorld().hits[0], number: 5000 + i, title: `BCIN-10864${i} near miss`, url: `https://github.com/mstr-kiai/react-report-editor/pull/${5000 + i}`,
}))

describe('readReleasePrs: a truncated search (M1)', () => {
  it('keys of a batch that hit the search limit are not cached: the next read searches and warns again', async () => {
    const world = ghWorld({ hits: [...ghWorld().hits, ...nearMisses()] })
    const first = await read({ world })
    expect(first.warnings).toEqual([{ code: 'GITHUB_SEARCH_LIMIT', keys: 5 }])
    expect(Object.hasOwn(first.cache.keys, 'BCIN-10864')).toBe(false)
    expect(Object.keys(first.cache.keys)).toHaveLength(9)
    const calls = []
    const second = await read({ world, calls, cache: first.cache })
    expect(calls.filter(isSearch).map((a) => a[2])).toContain('BCIN-10864 OR BCIN-10865 OR BCIN-10866 OR BCIN-10867 OR BCIN-10868 in:title')
    expect(second.warnings).toEqual([{ code: 'GITHUB_SEARCH_LIMIT', keys: 5 }])
  })
})

describe('readReleasePrs: a gh failure stops the searches, never throws', () => {
  it('a 403 on the 2nd search: rows of the 1st batch kept, a warning with the keys not searched, no further call', async () => {
    const calls = []
    const out = await read({ calls, world: ghWorld({ failAt: 2 }) })
    expect(calls.filter(isSearch)).toHaveLength(2)
    expect(refs(out.rows)).toEqual(['productstrings#17539:BCIN-10865', 'react-report-editor#1899:BCIN-10864', 'react-report-editor#1900:BCIN-10867', 'react-report-editor#1901:BCIN-10866', 'web-dossier#25611:BCIN-10868', 'workstation-homescreen-admin#939:BCIN-10865'])
    expect(out.warnings).toEqual([{ code: 'GITHUB_SEARCH_FAILED', error: 'HTTP 403: API rate limit exceeded for user (https://api.github.com/search/issues)', keysNotSearched: 9 }])
    expect(out.notes).toMatchObject({ searches: 2, keysSearched: 5, keysNotSearched: 9 })
    expect(Object.keys(out.cache.keys).sort()).toEqual(['BCIN-10864', 'BCIN-10865', 'BCIN-10866', 'BCIN-10867', 'BCIN-10868'])
  })

  it('keys not searched still emit their cached PRs, and else their stored ledger rows (so a partial read retires none of them)', async () => {
    const full = await read()
    const cacheOf = (keys) => ({ version: 1, keys: Object.fromEntries(keys.map((k) => [k, { ...full.cache.keys[k], prs: full.cache.keys[k].prs }])) })
    // 10935 is cached with its open PR (so it is searched first and fails); 10887 is not cached but stored.
    const stored = full.rows.filter((r) => r.facts.key === 'BCIN-10887').map((r) => ({ ...r, revision: 3 }))
    const out = await read({ world: ghWorld({ failAt: 1 }), cache: cacheOf(['BCIN-10935']), storedPrRows: stored })
    expect(refs(out.rows)).toEqual(['react-report-editor#1910:BCIN-10887', 'react-report-editor#1927:BCIN-10935'])
    expect(out.rows.find((r) => r.facts.key === 'BCIN-10887')).toEqual(full.rows.find((r) => r.facts.key === 'BCIN-10887'))
    expect(out.notes).toMatchObject({ searches: 1, keysSearched: 0, keysNotSearched: 14, carried: 1 })
  })

  it('a complete read carries nothing: a stored PR row no longer found is left to retire', async () => {
    const gone = { ...(await read()).rows[0], id: 'delivery-pr:26.12:mstr-kiai/react-report-editor#1:BCIN-10864', revision: 1 }
    const out = await read({ storedPrRows: [gone] })
    expect(out.rows.map((r) => r.id)).not.toContain(gone.id)
    expect(out.notes.carried).toBe(0)
  })

  it('when the Jira part was partial, stored PR rows of keys this read did not see are carried', async () => {
    const [sample] = (await read()).rows
    const kept = { ...sample, id: 'delivery-pr:26.12:mstr-kiai/react-report-editor#5:BCIN-6150', facts: { ...sample.facts, key: 'BCIN-6150', number: 5 } }
    const stored = { ...kept, revision: 2 }
    expect((await read({ storedPrRows: [stored], jiraComplete: true })).rows.map((r) => r.id)).not.toContain(kept.id)
    const partial = await read({ storedPrRows: [stored], jiraComplete: false })
    expect(partial.rows.find((r) => r.id === kept.id)).toEqual(kept)
    expect(partial.notes.carried).toBe(1)
  })

  it('no defect key → no gh call at all', async () => {
    const calls = []
    expect(await read({ calls, defects: [] })).toMatchObject({ rows: [], warnings: [] })
    expect(calls).toEqual([])
  })
})
