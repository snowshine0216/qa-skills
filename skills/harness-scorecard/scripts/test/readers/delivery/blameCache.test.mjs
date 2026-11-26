// The blame cache (SPEC-feature-delivery § 15.4): one entry per merged fix PR, read once. Real temp files.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cachedFix, emptyBlameCache, loadBlameCache, saveBlameCache, withFixes } from '../../../lib/readers/delivery/blameCache.mjs'

const SHA = 'b7dbd5c6c9c082789ac6abed8d4665baf5c0b872'
const FIX = {
  repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', mergedAt: '2026-10-10T13:34:03Z', base: SHA,
  files: 1, lines: 1, skipped: {}, changes: [{ repo: 'mstr-kiai/server', number: 12835, commit: SHA, committedAt: '2026-07-03T03:05:01Z', title: 'BCFR-3422; x', keys: ['BCFR-3422'], lines: 1 }],
}
const dirs = []
const tmp = () => { const dir = mkdtempSync(join(tmpdir(), 'blame-cache-')); dirs.push(dir); return join(dir, 'cache', 'delivery-blame.json') }
afterEach(() => { dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })) })

describe('blame cache', () => {
  it('a fix PR result goes in and comes back; the input cache is not changed', () => {
    const empty = emptyBlameCache()
    const next = withFixes(empty, [FIX], '2026-11-26T08:00:00.000Z')
    expect(cachedFix(empty, FIX)).toBeNull()
    expect(cachedFix(next, FIX)).toEqual(FIX)
    expect(next.prs['mstr-kiai/server#14314'].readAt).toBe('2026-11-26T08:00:00.000Z')
  })

  it('saves and loads; a bad entry is dropped on load, a bad file is an empty cache', () => {
    const path = tmp()
    saveBlameCache(path, withFixes(emptyBlameCache(), [FIX], '2026-11-26T08:00:00.000Z'))
    expect(cachedFix(loadBlameCache(path), FIX)).toEqual(FIX)
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    raw.prs['o/r#1'] = { readAt: 'x', result: { repo: 'o/r', number: 1, changes: 'nope' } }
    writeFileSync(path, JSON.stringify(raw))
    expect(Object.keys(loadBlameCache(path).prs)).toEqual(['mstr-kiai/server#14314'])
    writeFileSync(path, '{not json')
    expect(loadBlameCache(path)).toEqual(emptyBlameCache())
    expect(loadBlameCache(null)).toEqual(emptyBlameCache())
  })

  it('a cache written under another version (an older line rule) is dropped whole', () => {
    const path = tmp()
    saveBlameCache(path, { ...withFixes(emptyBlameCache(), [FIX], '2026-11-26T08:00:00.000Z'), version: 1 })
    expect(loadBlameCache(path)).toEqual(emptyBlameCache())
    expect(emptyBlameCache().version).toBe(3)
  })

  it('an entry filed under another PR, or a change with bad field types, is dropped on load', () => {
    const path = tmp()
    const good = withFixes(emptyBlameCache(), [FIX], '2026-11-26T08:00:00.000Z')
    const moved = { ...good, prs: { ...good.prs, 'mstr-kiai/server#1': good.prs['mstr-kiai/server#14314'] } }
    const badChange = { ...FIX, number: 2, changes: [{ ...FIX.changes[0], number: 'x' }] }
    const badKeys = { ...FIX, number: 3, changes: [{ ...FIX.changes[0], keys: [7] }] }
    saveBlameCache(path, { ...moved, prs: { ...moved.prs, 'mstr-kiai/server#2': { readAt: 'x', result: badChange }, 'mstr-kiai/server#3': { readAt: 'x', result: badKeys } } })
    expect(Object.keys(loadBlameCache(path).prs)).toEqual(['mstr-kiai/server#14314'])
  })
})
