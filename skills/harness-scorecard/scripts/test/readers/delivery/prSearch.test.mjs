// The delivery PR search (SPEC-feature-delivery §4, plan D7): pure batching, gh arguments, whole-token key
// matching and hit normalization over the frozen 2026-11-24 golden hits.
import { describe, expect, it } from 'vitest'
import { hitsByKey, prRecord, prSearchArgs, searchBatches, titleHasKey } from '../../../lib/readers/delivery/prSearch.mjs'
import { goldenHits } from './fakeGh.mjs'

const OWNERS = ['mstr-kiai', 'mstr-modules']
const hit = (number) => goldenHits().find((h) => h.number === number)

describe('searchBatches and prSearchArgs', () => {
  it('at most 5 keys per query, unique and in key order; bad keys are never put into a query', () => {
    const keys = ['BCIN-10870', 'BCIN-10864', 'BCIN-10865', 'BCIN-10864', 'x OR y', 'BCIN-10866', 'BCIN-10867', 'BCIN-10868', 'BCIN-10869']
    expect(searchBatches(keys)).toEqual([
      ['BCIN-10864', 'BCIN-10865', 'BCIN-10866', 'BCIN-10867', 'BCIN-10868'],
      ['BCIN-10869', 'BCIN-10870'],
    ])
    expect(searchBatches([])).toEqual([])
  })

  it('one read-only `gh search prs` per batch: the keys ORed in the title, every owner, the fields and limit 100', () => {
    expect(prSearchArgs(['BCIN-10864', 'BCIN-10865'], OWNERS)).toEqual([
      'search', 'prs', 'BCIN-10864 OR BCIN-10865 in:title', '--owner', 'mstr-kiai', '--owner', 'mstr-modules',
      '--json', 'repository,number,title,author,state,createdAt,closedAt,labels,url', '--limit', '100',
    ])
  })
})

describe('titleHasKey: the key as a whole token', () => {
  it('matches the MOSS "<KEY>; <summary>" title and a person\'s "<KEY>: …" title', () => {
    expect(titleHasKey('BCIN-10864; fix react-report-editor defect', 'BCIN-10864')).toBe(true)
    expect(titleHasKey('[BCIN-10865] update strings', 'BCIN-10865')).toBe(true)
  })

  it('BCIN-1086 never matches a title with BCIN-10864, nor XBCIN-1086', () => {
    expect(titleHasKey('BCIN-10864; fix', 'BCIN-1086')).toBe(false)
    expect(titleHasKey('XBCIN-1086 fix', 'BCIN-1086')).toBe(false)
    expect(titleHasKey('BCIN-1086_02 TC', 'BCIN-1086')).toBe(true)
  })
})

describe('prRecord and hitsByKey', () => {
  it('normalizes a gh search hit: repo with owner, author login, lower-case state, label names', () => {
    expect(prRecord(hit(1899))).toEqual({
      repo: 'mstr-kiai/react-report-editor', number: 1899, url: 'https://github.com/mstr-kiai/react-report-editor/pull/1899',
      author: 'svs-moss_mstr', state: 'merged', createdAt: '2026-11-17T08:00:00Z', closedAt: '2026-11-18T03:10:00Z',
      labels: ['defect-fix-by-mstr-agent-coding'],
    })
    expect(prRecord({ ...hit(1927), state: 'OPEN' })).toMatchObject({ state: 'open', closedAt: null })
  })

  it('a malformed hit is null', () => {
    expect(prRecord({ ...hit(1899), number: 'x' })).toBeNull()
    expect(prRecord({ ...hit(1899), state: 'draft' })).toBeNull()
    expect(prRecord({ ...hit(1899), createdAt: 'yesterday' })).toBeNull()
    expect(prRecord(null)).toBeNull()
  })

  it('groups a batch\'s hits by the keys their titles carry; near misses and other owners are dropped', () => {
    const outside = { ...hit(1899), repository: { name: 'StrategyAgent', nameWithOwner: 'haoxu_mstr/StrategyAgent' } }
    const { byKey, quarantine } = hitsByKey([...goldenHits(), outside, { number: 1 }], ['BCIN-10864', 'BCIN-10865', 'BCIN-10869'], OWNERS)
    expect([...byKey.keys()]).toEqual(['BCIN-10864', 'BCIN-10865', 'BCIN-10869'])
    expect(byKey.get('BCIN-10864').map((p) => p.number)).toEqual([1899])
    expect(byKey.get('BCIN-10865').map((p) => p.number)).toEqual([17539, 939])
    expect(byKey.get('BCIN-10869')).toEqual([])
    expect(quarantine).toEqual([{ ref: 'github:unknown#1', reason: 'BAD_PR', detail: null }])
  })
})
