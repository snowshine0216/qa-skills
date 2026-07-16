import { describe, it, expect } from 'vitest'
import {
  discoverCandidates,
  parseCandidateKey,
  isFolderOrIndexPage,
  catalogStats,
} from '../../lib/sibling/candidateDiscovery.mjs'

const PROFILE = { current_key: 'BCIN-9001' }

describe('parseCandidateKey', () => {
  it('parses the leading Jira key from a title', () => {
    expect(parseCandidateKey('BCIN-7289: Embedding Report Editor In Workstation')).toBe('BCIN-7289')
  })

  it('parses a leading key with no colon separator', () => {
    expect(parseCandidateKey('BCIN-7289 Embedding Report Editor')).toBe('BCIN-7289')
  })

  it('returns null when the title has no leading Jira key', () => {
    expect(parseCandidateKey('Executive Summaries Per Month')).toBeNull()
    expect(parseCandidateKey('24.10')).toBeNull()
  })
})

describe('isFolderOrIndexPage', () => {
  it('treats a bare YY.MM title as a folder page', () => {
    expect(isFolderOrIndexPage({ title: '24.10' })).toBe(true)
  })

  it('treats a bare YY_MM title as a folder page', () => {
    expect(isFolderOrIndexPage({ title: '24_10' })).toBe(true)
  })

  it('does not treat an ordinary sibling title as a folder page', () => {
    expect(isFolderOrIndexPage({ title: 'BCIN-7289: Embedding Report Editor' })).toBe(false)
    expect(isFolderOrIndexPage({ title: 'Executive Summaries Per Month' })).toBe(false)
  })
})

function makeSearchDeps(rowsByQuery) {
  return async ({ cql }) => ({ rows: rowsByQuery[cql] || [], nextStart: null })
}

function makeChildrenDeps(rowsByPageId) {
  return async ({ pageId }) => ({ rows: rowsByPageId[pageId] || [], nextStart: null })
}

describe('discoverCandidates', () => {
  it('excludes a candidate whose own parsed key equals the current Jira key', async () => {
    const deps = {
      searchPages: makeSearchDeps({
        q1: [{ id: '1', title: 'BCIN-9001: Old Plan', excerpt: 'the current feature itself' }],
      }),
      listChildren: makeChildrenDeps({}),
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: ['q1'], indexPageId: 'idx', deps })
    expect(candidates).toHaveLength(0)
  })

  // M1 (adversarial review): parseCandidateKey's own regex is
  // case-insensitive ([A-Za-z]), so the exclusion check must be too --
  // otherwise a differently-cased self-titled page (a defense-in-depth gap,
  // since these feature-page titles are conventionally uppercase) would slip
  // past exclusion.
  it('excludes a candidate whose own parsed key equals the current Jira key case-insensitively', async () => {
    const deps = {
      searchPages: makeSearchDeps({
        q1: [{ id: '1', title: 'bcin-9001: old plan lowercase self-reference', excerpt: 'the current feature itself, lowercase' }],
      }),
      listChildren: makeChildrenDeps({}),
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: ['q1'], indexPageId: 'idx', deps })
    expect(candidates).toHaveLength(0)
  })

  it('keeps a candidate that merely mentions the current key in its excerpt', async () => {
    const deps = {
      searchPages: makeSearchDeps({
        q1: [{ id: '2', title: 'BCIN-9002: Adjacent Plan', excerpt: 'related to BCIN-9001 but distinct' }],
      }),
      listChildren: makeChildrenDeps({}),
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: ['q1'], indexPageId: 'idx', deps })
    expect(candidates).toHaveLength(1)
    expect(candidates[0].page_id).toBe('2')
    expect(candidates[0].page_key).toBe('BCIN-9002')
  })

  it('excludes a folder/index page even if it surfaces via search', async () => {
    const deps = {
      searchPages: makeSearchDeps({
        q1: [{ id: 'folder-1', title: '24.10', excerpt: '' }],
      }),
      listChildren: makeChildrenDeps({}),
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: ['q1'], indexPageId: 'idx', deps })
    expect(candidates).toHaveLength(0)
  })

  it('unions search and folder-catalog results, deduping and merging fields by page id', async () => {
    const deps = {
      searchPages: makeSearchDeps({
        q1: [{ id: '3', title: 'BCIN-9003: Shared Plan', excerpt: 'from search' }],
      }),
      listChildren: makeChildrenDeps({
        idx: [{ id: 'f2410', title: '24.10' }],
        f2410: [{ id: '3', title: 'BCIN-9003: Shared Plan' }, { id: '4', title: 'BCIN-9004: Folder Only' }],
      }),
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: ['q1'], indexPageId: 'idx', deps })
    expect(candidates).toHaveLength(2)
    const shared = candidates.find((c) => c.page_id === '3')
    expect(shared.excerpt).toBe('from search')
    expect(shared.folder_id).toBe('f2410')
    expect(shared.recency).toBe(2410)
    const folderOnly = candidates.find((c) => c.page_id === '4')
    expect(folderOnly.folder_id).toBe('f2410')
    expect(folderOnly.excerpt).toBe('')
  })

  it('skips an unparseable folder child without traversing into it', async () => {
    const calledPageIds = []
    const deps = {
      searchPages: makeSearchDeps({}),
      listChildren: async ({ pageId }) => {
        calledPageIds.push(pageId)
        if (pageId === 'idx') {
          return {
            rows: [
              { id: 'exec', title: 'Executive Summaries Per Month' },
              { id: 'f2410', title: '24.10' },
            ],
            nextStart: null,
          }
        }
        if (pageId === 'f2410') return { rows: [{ id: '5', title: 'BCIN-9005: Real Plan' }], nextStart: null }
        return { rows: [], nextStart: null }
      },
    }
    const { candidates } = await discoverCandidates({ profile: PROFILE, queries: [], indexPageId: 'idx', deps })
    expect(calledPageIds).not.toContain('exec')
    expect(candidates.map((c) => c.page_id)).toEqual(['5'])
  })

  it('sets degraded and names the failed source when search throws but the folder catalog succeeds', async () => {
    const deps = {
      searchPages: async () => {
        throw new Error('search boom')
      },
      listChildren: makeChildrenDeps({
        idx: [{ id: 'f2410', title: '24.10' }],
        f2410: [{ id: '6', title: 'BCIN-9006: Folder Plan' }],
      }),
    }
    const { candidates, degraded, sources } = await discoverCandidates({
      profile: PROFILE,
      queries: ['q1'],
      indexPageId: 'idx',
      deps,
    })
    expect(degraded).toBe(true)
    expect(sources).toContainEqual(expect.objectContaining({ name: 'search', ok: false }))
    expect(sources).toContainEqual(expect.objectContaining({ name: 'folder-catalog', ok: true }))
    expect(candidates.map((c) => c.page_id)).toEqual(['6'])
  })

  it('only traverses the newest 12 parseable month folders', async () => {
    const folderRows = Array.from({ length: 13 }, (_, i) => ({ id: `f-${2401 + i}`, title: `${String(24).padStart(2, '0')}.${String(i + 1).padStart(2, '0')}` }))
    const childrenByFolder = {}
    for (const f of folderRows) childrenByFolder[f.id] = [{ id: `page-${f.id}`, title: `BCIN-91${f.id.slice(-2)}: Plan` }]
    const calledFolderIds = []
    const deps = {
      searchPages: makeSearchDeps({}),
      listChildren: async ({ pageId }) => {
        if (pageId === 'idx') return { rows: folderRows, nextStart: null }
        calledFolderIds.push(pageId)
        return { rows: childrenByFolder[pageId] || [], nextStart: null }
      },
    }
    await discoverCandidates({ profile: PROFILE, queries: [], indexPageId: 'idx', deps })
    expect(calledFolderIds).toHaveLength(12)
  })
})

describe('catalogStats', () => {
  it('computes N, oldestYYMM, and an idf map over the deduplicated candidate set', () => {
    const candidates = [
      { page_id: '1', title: 'Object Browser Notes', excerpt: 'browser information', recency: 2405 },
      { page_id: '2', title: 'Report Library', excerpt: 'general', recency: 2401 },
    ]
    const stats = catalogStats(candidates)
    expect(stats.N).toBe(2)
    expect(stats.oldestYYMM).toBe(2401)
    expect(stats.idf.get('browser')).toBeGreaterThan(0)
  })

  it('returns a null oldestYYMM when no candidate has a parsed recency', () => {
    const stats = catalogStats([{ page_id: '1', title: 'x', excerpt: '' }])
    expect(stats.oldestYYMM).toBeNull()
  })
})
