import { describe, expect, it } from 'vitest'
import {
  expandAllReleaseTargets,
  normalizeReleaseKey,
  selectReleaseFolders,
} from '../../lib/confluence-sync/releaseTargets.mjs'

describe('releaseTargets', () => {
  it('normalizes release titles into stable comparable keys', () => {
    expect(normalizeReleaseKey('26.08')).toBe('26.08')
    expect(normalizeReleaseKey('26_8')).toBe('26.08')
    expect(normalizeReleaseKey(' 26.8 ')).toBe('26.08')
    expect(normalizeReleaseKey('26.08 Release')).toBe('26.08')
  })

  it('selects valid release folders in deterministic order and ignores non-release children', () => {
    const children = [
      { page_id: '301', title: 'Notes', parent_id: '100' },
      { page_id: '303', title: '26.07', parent_id: '100' },
      { page_id: '302', title: '26.08', parent_id: '100' },
    ]

    const result = selectReleaseFolders(children, '^(\\d{2})[._](\\d{2})$')

    expect(result.folders).toEqual([
      { page_id: '303', title: '26.07', release_key: '26.07' },
      { page_id: '302', title: '26.08', release_key: '26.08' },
    ])
    expect(result.diagnostics).toEqual([])
  })

  it('maps live listChildren rows with id (no page_id) to numeric page_id values in the same deterministic order', () => {
    const children = [
      { id: '301', title: 'Notes', parent_id: '100' },
      { id: '303', title: '26.07', parent_id: '100' },
      { id: '302', title: '26.08', parent_id: '100' },
    ]

    const result = selectReleaseFolders(children, '^(\\d{2})[._](\\d{2})$')

    expect(result.folders).toEqual([
      { page_id: '303', title: '26.07', release_key: '26.07' },
      { page_id: '302', title: '26.08', release_key: '26.08' },
    ])
    expect(result.diagnostics).toEqual([])
  })

  it('reports release key collisions with both page IDs when normalized folders disagree on identity', () => {
    const children = [
      { page_id: '401', title: '26.8', parent_id: '100' },
      { page_id: '402', title: '26.08', parent_id: '100' },
    ]

    const result = selectReleaseFolders(children, '^(\\d{2})[._](\\d{1,2})$')

    expect(result.folders).toEqual([])
    expect(result.diagnostics).toEqual([
      {
        code: 'RELEASE_KEY_COLLISION',
        release_key: '26.08',
        page_ids: ['401', '402'],
        titles: ['26.8', '26.08'],
      },
    ])
  })

  it('fails closed on normalized-key collisions and keeps diagnostics canonical regardless of input order', () => {
    const a = selectReleaseFolders([
      { page_id: '402', title: '26.08', parent_id: '100' },
      { page_id: '401', title: '26.8', parent_id: '100' },
    ], '^(\\d{2})[._](\\d{1,2})$')
    const b = selectReleaseFolders([
      { page_id: '401', title: '26.8', parent_id: '100' },
      { page_id: '402', title: '26.08', parent_id: '100' },
    ], '^(\\d{2})[._](\\d{1,2})$')

    expect(a.folders).toEqual([])
    expect(b.folders).toEqual([])
    expect(a.diagnostics).toEqual([
      {
        code: 'RELEASE_KEY_COLLISION',
        release_key: '26.08',
        page_ids: ['401', '402'],
        titles: ['26.8', '26.08'],
      },
    ])
    expect(b.diagnostics).toEqual(a.diagnostics)
  })

  it('expands every configured source into frozen deterministic targets', () => {
    const sources = [
      { id: 'alpha' },
      { id: 'beta' },
    ]
    const discoveredFolders = [
      { source_id: 'beta', page_id: '502', title: '26.07', release_key: '26.07' },
      { source_id: 'alpha', page_id: '401', title: '26.08', release_key: '26.08' },
      { source_id: 'alpha', page_id: '400', title: '26.07', release_key: '26.07' },
    ]

    const result = expandAllReleaseTargets(sources, discoveredFolders)

    expect(result).toEqual([
      { source_id: 'alpha', release: '26.07', page_id: '400', title: '26.07' },
      { source_id: 'alpha', release: '26.08', page_id: '401', title: '26.08' },
      { source_id: 'beta', release: '26.07', page_id: '502', title: '26.07' },
    ])
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('filters to the explicit release target only', () => {
    const sources = [
      { id: 'alpha', release: '26.08' },
      { id: 'beta', release: '26.08' },
    ]
    const discoveredFolders = [
      { source_id: 'beta', page_id: '502', title: '26.07', release_key: '26.07' },
      { source_id: 'alpha', page_id: '401', title: '26.08', release_key: '26.08' },
      { source_id: 'beta', page_id: '503', title: '26.08', release_key: '26.08' },
    ]

    expect(expandAllReleaseTargets(sources, discoveredFolders)).toEqual([
      { source_id: 'alpha', release: '26.08', page_id: '401', title: '26.08' },
      { source_id: 'beta', release: '26.08', page_id: '503', title: '26.08' },
    ])
  })
})
