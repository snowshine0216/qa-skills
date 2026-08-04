import { describe, expect, it } from 'vitest'
import { deriveViewState, filterReleasePages, needsAttention, selectVisiblePage } from '../static/viewState.js'

const page = overrides => ({
  page_id: '1', feature_key: 'BCIN-8194', title: 'Snapshot subscription',
  classification: 'feature-qa-summary', knowledge_disposition: 'approved',
  xmind_status: 'not-attached', golden_status: 'not-admitted', generated_artifacts: [], ...overrides,
})

describe('knowledge dashboard view state', () => {
  it('searches exact declared fields case-insensitively', () => {
    const rows = [page({ generated_artifacts: [{ artifact_id: 'source:snapshot:1' }] })]

    expect(filterReleasePages(rows, ' SNAPSHOT:1 ', 'all')).toEqual(rows)
  })

  it('classifies attention from exact payload literals', () => {
    expect(needsAttention(page({ knowledge_disposition: 'staged' }))).toBe(true)
    expect(needsAttention(page({ golden_status: 'candidate' }))).toBe(true)
    expect(needsAttention(page({ xmind_status: 'blocked' }))).toBe(true)
    expect(needsAttention(page({ knowledge_disposition: 'approved' }))).toBe(false)
  })

  it('selects the first visible row when the previous selection is hidden', () => {
    const rows = [page({ page_id: '2' })]

    expect(selectVisiblePage(rows, page({ page_id: '1' }))).toBe(rows[0])
    expect(selectVisiblePage([], page({ page_id: '1' }))).toBeNull()
  })

  it('derives immutable release counts and the visible selection', () => {
    const rows = [page({ page_id: '1' }), page({ page_id: '2', golden_status: 'candidate' })]
    const state = {
      release: { pages: rows }, page: rows[0], releaseSearch: '', releaseFilter: 'attention',
      artifacts: [{ artifact_id: 'a', kind: 'source', status: 'ready' }], artifactSearch: '',
      evalRun: { result: { suites: [{ cases: [{ case_id: 'case-1' }] }] } },
    }

    expect(deriveViewState(state)).toMatchObject({
      artifactKinds: { source: 1 }, filteredArtifacts: state.artifacts, evalCases: [{ case_id: 'case-1' }],
      filteredPages: [rows[1]], releaseFilterCounts: { all: 2, attention: 1, resolved: 1 }, page: rows[1],
    })
    expect(state.page).toBe(rows[0])
  })
})
