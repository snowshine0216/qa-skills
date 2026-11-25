// The delivery PR cache (SPEC-feature-delivery §3 incremental GitHub reads, plan D7): a defect's PRs are
// reused while it is settled (resolved, none of its cached PRs open); real temp dir for the file.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyCache, isSettled, loadPrCache, savePrCache, splitKeys, withPrs, withSearched } from '../../../lib/readers/delivery/prCache.mjs'

const pr = (number, state) => ({ repo: 'mstr-kiai/react-report-editor', number, url: `https://github.com/mstr-kiai/react-report-editor/pull/${number}`, author: 'svs-moss_mstr', state, createdAt: '2026-11-17T08:00:00Z', closedAt: state === 'open' ? null : '2026-11-18T08:00:00Z', labels: [] })
const entry = (...prs) => ({ searchedAt: '2026-11-23T08:00:00.000Z', prs })
const CACHE = { version: 1, keys: { 'BCIN-1': entry(pr(1, 'merged')), 'BCIN-2': entry(pr(2, 'open')), 'BCIN-3': entry(), 'BCIN-4': entry(pr(4, 'closed')) } }

const RESOLVED = '2026-11-20T08:00:00.000+0000' // before every searchedAt above

describe('isSettled', () => {
  it('resolved and no cached PR open; a defect with no cached entry is never settled', () => {
    expect(isSettled('Done', CACHE.keys['BCIN-1'], RESOLVED)).toBe(true)
    expect(isSettled('Will Not Fix', CACHE.keys['BCIN-3'], RESOLVED)).toBe(true)
    expect(isSettled('Done', CACHE.keys['BCIN-2'], RESOLVED)).toBe(false)
    expect(isSettled(null, CACHE.keys['BCIN-1'], RESOLVED)).toBe(false)
    expect(isSettled('Done', null, RESOLVED)).toBe(false)
  })

  it('H1: an entry searched before the defect was resolved is not settled (a fix PR may have come after); no resolutiondate is not settled', () => {
    expect(isSettled('Done', CACHE.keys['BCIN-3'], '2026-11-23T09:00:00.000+0000')).toBe(false)
    expect(isSettled('Done', CACHE.keys['BCIN-3'], '2026-11-23T08:00:00.000Z')).toBe(true)
    expect(isSettled('Done', CACHE.keys['BCIN-3'], null)).toBe(false)
    expect(isSettled('Done', { ...CACHE.keys['BCIN-3'], searchedAt: 'yesterday' }, RESOLVED)).toBe(false)
  })
})

describe('splitKeys', () => {
  it('a settled defect comes from the cache; an unresolved one, one with an open cached PR, or one never searched is searched', () => {
    const defects = [
      { key: 'BCIN-1', resolution: 'Done' }, { key: 'BCIN-2', resolution: 'Done' }, { key: 'BCIN-3', resolution: 'Will Not Fix' },
      { key: 'BCIN-4', resolution: null }, { key: 'BCIN-5', resolution: 'Done' },
    ].map((d) => ({ ...d, resolutiondate: d.resolution ? RESOLVED : null }))
    const { search, cached } = splitKeys(defects, CACHE)
    expect(search).toEqual(['BCIN-2', 'BCIN-4', 'BCIN-5'])
    expect(cached).toEqual([{ key: 'BCIN-1', prs: [pr(1, 'merged')] }, { key: 'BCIN-3', prs: [] }])
  })

  it('H1: cached { searchedAt before the resolution, prs: [] } and the defect resolved later → searched again', () => {
    const { search, cached } = splitKeys([{ key: 'BCIN-3', resolution: 'Done', resolutiondate: '2026-11-23T10:00:00.000+0000' }], CACHE)
    expect(search).toEqual(['BCIN-3'])
    expect(cached).toEqual([])
  })
})

describe('withSearched', () => {
  it('replaces the searched keys\' entries and keeps every other one; the input cache is not changed', () => {
    const frozen = Object.freeze({ ...CACHE, keys: Object.freeze({ ...CACHE.keys }) })
    const next = withSearched(frozen, new Map([['BCIN-2', [pr(2, 'merged')]], ['BCIN-9', []]]), '2026-11-24T08:00:00.000Z')
    expect(next.keys['BCIN-2']).toEqual({ searchedAt: '2026-11-24T08:00:00.000Z', prs: [pr(2, 'merged')] })
    expect(next.keys['BCIN-9']).toEqual({ searchedAt: '2026-11-24T08:00:00.000Z', prs: [] })
    expect(next.keys['BCIN-1']).toBe(CACHE.keys['BCIN-1'])
    expect(frozen.keys['BCIN-2'].prs[0].state).toBe('open')
  })
})

describe('withPrs (T5)', () => {
  it('replaces the PRs of keys already cached, keeping their searchedAt; a key not cached is not added; the input is not changed', () => {
    const read = { author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'close' }
    const frozen = Object.freeze({ ...CACHE, keys: Object.freeze({ ...CACHE.keys }) })
    const next = withPrs(frozen, [{ key: 'BCIN-4', prs: [{ ...pr(4, 'closed'), closeComment: read }] }, { key: 'BCIN-9', prs: [] }])
    expect(next.keys['BCIN-4']).toEqual({ searchedAt: '2026-11-23T08:00:00.000Z', prs: [{ ...pr(4, 'closed'), closeComment: read }] })
    expect(Object.hasOwn(next.keys, 'BCIN-9')).toBe(false)
    expect(Object.hasOwn(frozen.keys['BCIN-4'].prs[0], 'closeComment')).toBe(false)
  })
})

describe('loadPrCache: closeComment (T5)', () => {
  it('a cached closeComment (object or null) round-trips; a malformed one makes its entry unusable', () => {
    const dir2 = mkdtempSync(join(tmpdir(), 'hs-pr-cache-'))
    const path = join(dir2, 'delivery-prs.json')
    const good = { version: 1, keys: { 'BCIN-4': entry({ ...pr(4, 'closed'), closeComment: { author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'close' } }), 'BCIN-5': entry({ ...pr(5, 'closed'), closeComment: null }) } }
    savePrCache(path, good)
    expect(loadPrCache(path)).toEqual(good)
    writeFileSync(path, JSON.stringify({ version: 1, keys: { 'BCIN-6': entry({ ...pr(6, 'closed'), closeComment: { body: 7 } }) } }))
    expect(loadPrCache(path)).toEqual(emptyCache())
    rmSync(dir2, { recursive: true, force: true })
  })
})

describe('loadPrCache / savePrCache (data dir JSON)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-pr-cache-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('round-trips; a missing, unreadable or wrong-shaped file is an empty cache; a malformed entry is dropped', () => {
    const path = join(dir, 'cache', 'delivery-prs.json')
    expect(loadPrCache(path)).toEqual(emptyCache())
    savePrCache(path, CACHE)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(CACHE)
    expect(loadPrCache(path)).toEqual(CACHE)
    writeFileSync(path, 'not json')
    expect(loadPrCache(path)).toEqual(emptyCache())
    writeFileSync(path, JSON.stringify({ version: 1, keys: { 'BCIN-1': CACHE.keys['BCIN-1'], 'BCIN-7': { prs: [{ number: 'x' }] }, 'BCIN-8': 'nope' } }))
    expect(loadPrCache(path)).toEqual({ version: 1, keys: { 'BCIN-1': CACHE.keys['BCIN-1'] } })
  })

  it('S2: a record whose repo is not owner/name or whose number is not a positive integer drops its entry (searched again)', () => {
    const path = join(dir, 'delivery-prs.json')
    const bad = (extra) => entry({ ...pr(9, 'merged'), ...extra })
    writeFileSync(path, JSON.stringify({ version: 1, keys: {
      'BCIN-1': CACHE.keys['BCIN-1'], 'BCIN-6': bad({ repo: '../../etc' }), 'BCIN-7': bad({ number: 0 }), 'BCIN-8': bad({ number: -3 }), 'BCIN-9': bad({ repo: 'a/b/c' }),
    } }))
    expect(loadPrCache(path)).toEqual({ version: 1, keys: { 'BCIN-1': CACHE.keys['BCIN-1'] } })
  })
})
