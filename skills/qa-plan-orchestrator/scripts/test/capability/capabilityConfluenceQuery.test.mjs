// Batch 2 decomposition (capabilityFetchHelpers.mjs, 222 lines -> split; no
// oversized function, but over the 200-line module limit). Confluence
// CQL-query construction + search-hit classification/selection extracted
// verbatim into their own leaf module — all pure, no I/O. Already
// characterized indirectly through capabilityFetchRunner.test.mjs (which
// imports these names from the capabilityFetchHelpers.mjs facade, unchanged
// and still passing); this file adds direct coverage through the new
// module's own public export surface.
import { describe, it, expect } from 'vitest'
import {
  classifyPageIdCandidates,
  classifyConfluenceFind,
  CONFLUENCE_SELECT_CEILING,
  clampSelectedHitIds,
  buildCapabilitySearchCql,
} from '../../lib/capability/capabilityConfluenceQuery.mjs'

describe('classifyPageIdCandidates', () => {
  it('is empty for zero ids', () => {
    expect(classifyPageIdCandidates([])).toEqual({ status: 'empty', pageId: null })
  })
  it('proceeds for exactly one (deduped) id', () => {
    expect(classifyPageIdCandidates(['42', '42'])).toEqual({ status: 'ok', pageId: '42' })
  })
  it('is ambiguous for more than one distinct id', () => {
    expect(classifyPageIdCandidates(['1', '2'])).toEqual({ status: 'error', pageId: null, reason: 'ambiguous', ids: ['1', '2'] })
  })
})

describe('classifyConfluenceFind', () => {
  it('is empty for no rows', () => {
    expect(classifyConfluenceFind([])).toEqual({ status: 'empty', hits: [] })
  })
  it('is single for one deduped row', () => {
    const rows = [{ id: '42', title: 'Sorting', excerpt: 'x' }]
    expect(classifyConfluenceFind(rows)).toEqual({ status: 'single', hits: [{ id: '42', title: 'Sorting', excerpt: 'x' }], pageId: '42' })
  })
  it('is ambiguous for more than one distinct row, carrying the full hit list', () => {
    const rows = [{ id: '1', title: 'A' }, { id: '2', title: 'B' }]
    const result = classifyConfluenceFind(rows)
    expect(result.status).toBe('ambiguous')
    expect(result.hits).toEqual([{ id: '1', title: 'A', excerpt: '' }, { id: '2', title: 'B', excerpt: '' }])
  })
})

describe('clampSelectedHitIds', () => {
  const hits = [{ id: '1' }, { id: '2' }, { id: '3' }]
  it('drops ids that are not real hits', () => {
    expect(clampSelectedHitIds(['1', 'not-a-hit'], hits)).toEqual(['1'])
  })
  it('dedupes and clamps to the ceiling', () => {
    expect(clampSelectedHitIds(['1', '1', '2', '3'], hits, 2)).toEqual(['1', '2'])
  })
  it('defaults the ceiling to CONFLUENCE_SELECT_CEILING', () => {
    expect(CONFLUENCE_SELECT_CEILING).toBe(10)
  })
})

describe('buildCapabilitySearchCql', () => {
  it('builds a siteSearch CQL clause', () => {
    expect(buildCapabilitySearchCql('Advanced Sort')).toBe('type = page AND siteSearch ~ "Advanced Sort"')
  })
  it('escapes quotes and backslashes in the reference', () => {
    expect(buildCapabilitySearchCql('say "hi" \\ok')).toBe('type = page AND siteSearch ~ "say \\"hi\\" \\\\ok"')
  })
})
