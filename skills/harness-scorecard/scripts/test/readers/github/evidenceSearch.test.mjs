import { describe, expect, it } from 'vitest'
import { batchSearchArgs, chunk, searchEvidence } from '../../../lib/readers/github/evidenceSearch.mjs'

const READ_AT = '2026-11-29T00:00:00Z'
const hit = (key, number, repo = 'mstr-kiai/web-dossier') => ({ repository: { nameWithOwner: repo }, number, title: `[${key}] fix` })
const keysOf = (args) => args.slice(2, args.indexOf('in:title')).filter((t) => t !== 'OR')

// A fake gh search: each key's hits come from `byKey`; the OR query returns their union, each PR once.
const fakeSearch = (byKey, { fail = () => false } = {}) => {
  const calls = []
  const run = async (args) => {
    calls.push(args)
    const keys = keysOf(args)
    if (fail(keys)) throw Object.assign(new Error('boom'), { stderr: 'HTTP 502: Bad Gateway' })
    const hits = keys.flatMap((k) => byKey[k] ?? [])
    return { stdout: JSON.stringify([...new Map(hits.map((h) => [`${h.repository.nameWithOwner}#${h.number}`, h])).values()]) }
  }
  return { run, calls }
}
const noPause = async () => {}

describe('chunk', () => {
  it('splits keys into batches of at most size, in order', () => {
    expect(chunk(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']])
    expect(chunk([], 3)).toEqual([])
  })
})

describe('batchSearchArgs', () => {
  it('keeps the single-key query unchanged', () => {
    expect(batchSearchArgs(['BCIN-1'])).toEqual(['search', 'prs', 'BCIN-1', 'in:title', '--owner', 'mstr-kiai', '--merged', '--limit', '100', '--json', 'repository,number,title'])
  })

  it('ORs several keys as separate arguments', () => {
    expect(batchSearchArgs(['BCIN-1', 'BCED-2', 'BCFR-3']).slice(0, 8)).toEqual(['search', 'prs', 'BCIN-1', 'OR', 'BCED-2', 'OR', 'BCFR-3', 'in:title'])
  })
})

describe('searchEvidence (batched)', () => {
  it('searches 60 keys in 3 calls and counts each key from its own titles', async () => {
    const keys = Array.from({ length: 60 }, (_, i) => `BCIN-${100 + i}`)
    const gh = fakeSearch({ 'BCIN-100': [hit('BCIN-100', 1)], 'BCIN-159': [hit('BCIN-159', 2), hit('BCIN-159', 3)] })
    const out = await searchEvidence(gh.run, keys, { pause: noPause, readAt: READ_AT, batchSize: 25 })
    expect(gh.calls).toHaveLength(3)
    expect(Object.keys(out.evidence)).toHaveLength(60)
    expect(out.evidence['BCIN-100']).toEqual({ mergedPrs: 1, prs: [{ repo: 'mstr-kiai/web-dossier', number: 1 }], checkedAt: READ_AT })
    expect(out.evidence['BCIN-159'].mergedPrs).toBe(2)
    expect(out.evidence['BCIN-130']).toEqual({ mergedPrs: 0, prs: [], checkedAt: READ_AT })
    expect(out.warnings).toEqual([])
  })

  it('does not credit a key with a hit that names a neighbour key', async () => {
    const gh = fakeSearch({ 'BCIN-10': [hit('BCIN-107', 9)], 'BCIN-107': [hit('BCIN-107', 9)] })
    const out = await searchEvidence(gh.run, ['BCIN-10', 'BCIN-107'], { pause: noPause, readAt: READ_AT })
    expect(out.evidence['BCIN-10'].mergedPrs).toBe(0)
    expect(out.evidence['BCIN-107'].mergedPrs).toBe(1)
  })

  it('splits a batch that may be truncated at the limit and searches the halves', async () => {
    const many = Array.from({ length: 100 }, (_, i) => hit('BCIN-1', 1000 + i))
    const gh = fakeSearch({ 'BCIN-1': many.slice(0, 60), 'BCIN-2': many.slice(60).map((h) => ({ ...h, title: '[BCIN-2] x' })), 'BCIN-3': [] })
    const out = await searchEvidence(gh.run, ['BCIN-1', 'BCIN-2', 'BCIN-3'], { pause: noPause, readAt: READ_AT, limit: 100 })
    // [1,2,3] and [1,2] each fill the limit, so both are split; [3] alone is not.
    expect(gh.calls.map(keysOf)).toEqual([['BCIN-1', 'BCIN-2', 'BCIN-3'], ['BCIN-1', 'BCIN-2'], ['BCIN-1'], ['BCIN-2'], ['BCIN-3']])
    expect(out.evidence['BCIN-1'].mergedPrs).toBe(60)
    expect(out.evidence['BCIN-2'].mergedPrs).toBe(40)
  })

  it('gives one GH_FAILED warning per key of a failed batch and keeps the other batches', async () => {
    const gh = fakeSearch({ 'BCIN-3': [hit('BCIN-3', 7)] }, { fail: (keys) => keys.includes('BCIN-1') })
    const out = await searchEvidence(gh.run, ['BCIN-1', 'BCIN-2', 'BCIN-3'], { pause: noPause, readAt: READ_AT, batchSize: 2 })
    expect(out.warnings).toEqual([
      { ref: 'search:BCIN-1', reason: 'GH_FAILED', detail: 'HTTP 502: Bad Gateway' },
      { ref: 'search:BCIN-2', reason: 'GH_FAILED', detail: 'HTTP 502: Bad Gateway' },
    ])
    expect(Object.keys(out.evidence)).toEqual(['BCIN-3'])
  })

  it('pauses between calls, never before the first', async () => {
    const gh = fakeSearch({})
    let pauses = 0
    await searchEvidence(gh.run, ['A-1', 'A-2', 'A-3'], { pause: async () => { pauses += 1 }, readAt: READ_AT, batchSize: 1 })
    expect(gh.calls).toHaveLength(3)
    expect(pauses).toBe(2)
  })

  it('reports progress after each call as keys done of total', async () => {
    const gh = fakeSearch({})
    const events = []
    await searchEvidence(gh.run, ['A-1', 'A-2', 'A-3'], { pause: noPause, readAt: READ_AT, batchSize: 2, onProgress: (e) => events.push(e) })
    expect(events).toEqual([{ done: 2, total: 3 }, { done: 3, total: 3 }])
  })

  it('makes no call for no keys', async () => {
    const gh = fakeSearch({})
    expect(await searchEvidence(gh.run, [], { pause: noPause, readAt: READ_AT })).toEqual({ evidence: {}, warnings: [] })
    expect(gh.calls).toEqual([])
  })
})
