import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { evidenceFor, keysToSearch } from '../../../lib/readers/github/evidence.mjs'

const FIXTURES = join(import.meta.dirname, '../../fixtures/github')
const results = JSON.parse(readFileSync(join(FIXTURES, 'search-BCIN-10706.json'), 'utf8'))

describe('evidenceFor', () => {
  it('counts merged mstr-kiai PRs whose title really names the key', () => {
    expect(evidenceFor('BCIN-10706', results, '2026-11-14T00:00:00Z')).toEqual({
      mergedPrs: 2,
      prs: [{ repo: 'mstr-kiai/web-dossier', number: 25480 }, { repo: 'mstr-kiai/productstrings', number: 17090 }],
      checkedAt: '2026-11-14T00:00:00Z',
    })
  })

  it('does not count a body-only match, a TC id under the key, a longer key or another owner', () => {
    const only = (number) => results.filter((r) => r.number === number)
    expect(evidenceFor('BCIN-10706', only(25481), 't').mergedPrs).toBe(0)  // matched the body only
    expect(evidenceFor('BCIN-10706', only(25482), 't').mergedPrs).toBe(0)  // BCIN-10706_02 is a TC id
    expect(evidenceFor('BCIN-10706', only(25483), 't').mergedPrs).toBe(0)  // BCIN-107060
    expect(evidenceFor('BCIN-10706', only(99), 't').mergedPrs).toBe(0)     // not in mstr-kiai
  })
})

describe('keysToSearch', () => {
  it('skips keys answered in the cache, QAC- keys and duplicates', () => {
    const cache = { 'BCIN-1': { mergedPrs: 1, prs: [], checkedAt: 'x' } }
    expect(keysToSearch(['BCIN-1', 'BCIN-2', 'QAC-569', 'BCIN-2', 'BCED-7'], cache)).toEqual(['BCIN-2', 'BCED-7'])
  })
})
