import { describe, expect, it } from 'vitest'
import {
  NAVIGATION_IDS, artifactModal, closeTopModal, createInitialState, deriveViewState, filterReleasePages,
  isInventorySearchShortcut, needsAttention, openModal, routeFromHash, selectVisiblePage,
} from '../static/viewState.js'

const page = overrides => ({
  page_id: '1', feature_key: 'BCIN-8194', title: 'Snapshot subscription',
  classification: 'feature-qa-summary', knowledge_disposition: 'approved',
  xmind_status: 'not-attached', golden_status: 'not-admitted', generated_artifacts: [], ...overrides,
})

describe('knowledge dashboard release search', () => {
  it.each([
    ['feature key', { feature_key: 'BCIN-2' }, 'bcin-2'],
    ['title', { title: 'Beta Console' }, 'beta console'],
    ['page ID', { page_id: '99182' }, '99182'],
    ['classification', { classification: 'compliance-audit' }, 'COMPLIANCE-AUDIT'],
    ['knowledge disposition', { knowledge_disposition: 'needs-review' }, 'needs-review'],
    ['XMind state', { xmind_status: 'converted' }, 'CONVERTED'],
    ['golden state', { golden_status: 'candidate' }, 'candidate'],
    ['artifact ID', { generated_artifacts: [{ artifact_id: 'source:snapshot:1' }] }, 'SNAPSHOT:1'],
  ])('searches the declared %s field case-insensitively', (_name, overrides, query) => {
    const rows = [page(overrides)]

    expect(filterReleasePages(rows, query, 'all')).toEqual(rows)
  })

  it.each(['featureKey', 'source_url', 'sourceUrl', 'status', 'error'])('does not search the unapproved %s field', field => {
    const rows = [page({ [field]: `hidden-${field}-needle` })]

    expect(filterReleasePages(rows, `hidden-${field}-needle`, 'all')).toEqual([])
  })

  it('normalizes whitespace and matches a substring spanning declared fields', () => {
    const rows = [page({ feature_key: 'BCIN-2', title: 'Beta Console' })]

    expect(filterReleasePages(rows, '  bcin-2   BETA  ', 'all')).toEqual(rows)
  })
})

describe('knowledge dashboard derived state', () => {
  it('searches inventory file names while retaining semantic-title search', () => {
    const artifact = {
      artifact_id: 'proposal:one', file_name: '2dad.json', title: 'Semantic title', source: 'Repository',
      path: 'ignored.md', category: 'domain', status: 'draft', tags: [],
    }
    const state = {
      release: { pages: [] }, releaseSearch: '', releaseFilter: 'all', artifactSearch: '', artifacts: [artifact],
      inventory: { query: '2dad.json', status: 'all', type: 'all', sort: 'recent', includeSystem: false, selectedArtifactId: null },
    }

    expect(deriveViewState(state).visibleInventory).toEqual([artifact])
  })

  it('searches raw API inventory records by their exact source path', () => {
    const artifact = {
      artifact_id: 'proposal:path', file_name: 'path.json', title: 'Semantic title', source: 'Repository',
      source_path: 'staging/exact-raw-path.json', path: 'ignored.md', category: 'domain', status: 'draft', tags: [],
    }
    const state = {
      release: { pages: [] }, releaseSearch: '', releaseFilter: 'all', artifactSearch: '', artifacts: [artifact],
      inventory: { query: 'exact-raw-path.json', status: 'all', type: 'all', sort: 'recent', includeSystem: false, selectedArtifactId: null },
    }

    expect(deriveViewState(state).visibleInventory).toEqual([artifact])
  })

  it('sorts visible inventory by file name and stable ID for the Filename option', () => {
    const artifacts = [
      { artifact_id: 'proposal:b', file_name: '2dad.json', title: 'Alpha', category: 'domain', status: 'draft' },
      { artifact_id: 'proposal:a', file_name: '2dad.json', title: 'Zulu', category: 'domain', status: 'draft' },
      { artifact_id: 'proposal:c', file_name: '1abc.json', title: 'Later', category: 'domain', status: 'draft' },
    ]
    const state = {
      release: { pages: [] }, releaseSearch: '', releaseFilter: 'all', artifactSearch: '', artifacts,
      inventory: { query: '', status: 'all', type: 'all', sort: 'title', includeSystem: false, selectedArtifactId: null },
    }

    expect(deriveViewState(state).visibleInventory.map(item => item.artifact_id)).toEqual(['proposal:c', 'proposal:a', 'proposal:b'])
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

  it('clears a stale artifact preview when search changes the selected page', () => {
    const rows = [page({ page_id: '1' }), page({ page_id: '2', title: 'Beta' })]
    const preview = { artifact_id: 'page-1:artifact', digest: 'sha256:old' }
    const state = {
      release: { pages: rows }, page: rows[0], preview, releaseSearch: 'Beta', releaseFilter: 'all',
      artifacts: [], artifactSearch: '',
    }

    expect(deriveViewState(state)).toMatchObject({ page: rows[1], preview: null })
    expect(state).toMatchObject({ page: rows[0], preview })
  })

  it('counts every visible inventory status including zeros', () => {
    const state = {
      release: { pages: [] }, releaseSearch: '', releaseFilter: 'all', artifactSearch: '',
      artifacts: [
        { artifact_id: 'draft', category: 'domain', status: 'draft' },
        { artifact_id: 'processed', category: 'domain', status: 'processed' },
      ],
      inventory: { query: '', status: 'all', type: 'all', sort: 'recent', includeSystem: false, selectedArtifactId: null },
    }

    expect(deriveViewState(state).inventoryCounts).toEqual({
      operator: 2, system: 0,
      statuses: {
        draft: 1, 'needs-review': 0, 'needs-process': 0, 'changes-requested': 0,
        published: 0, processed: 1, rejected: 0,
      },
    })
  })
})

describe('knowledge operations shell state', () => {
  it('exposes a pure immutable submission-attempt constructor', async () => {
    const viewState = await import('../static/viewState.js')

    expect(viewState.freezeSubmissionAttempt).toEqual(expect.any(Function))
    const snapshot = {
      artifact_id: 'proposal:one', digest: 'sha256:one', version: 3,
      review: { status: 'needs-review' },
    }
    const attempt = viewState.freezeSubmissionAttempt({
      action: 'approve', rationale: '  Bounded rationale.  ', snapshot, requestId: 'request-1',
    })

    expect(attempt).toEqual({
      action: 'approve', requestId: 'request-1',
      binding: { artifactId: 'proposal:one', digest: 'sha256:one', status: 'needs-review', version: 3 },
      payload: {
        action: 'approve', actor: 'local-operator', comment: 'Bounded rationale.',
        expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3,
        request_id: 'request-1',
      },
    })
    expect(Object.isFrozen(attempt)).toBe(true)
    expect(Object.isFrozen(attempt.binding)).toBe(true)
    expect(Object.isFrozen(attempt.payload)).toBe(true)
  })

  it('opens Inventory with an exact ready inline-review snapshot', () => {
    const artifact = { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'needs-review' }, version: 3 }

    expect(artifactModal({ artifact, feedbackSession: {}, triggerId: 'open-one', scrollY: 0 })).toMatchObject({
      id: 'artifact', artifact,
      inlineReview: { preview: { phase: 'ready', value: artifact }, rationale: '' },
    })
  })

  it('starts on Inventory with the accepted Review Center destination', () => {
    expect(NAVIGATION_IDS).toEqual(['inventory', 'review-center', 'sync', 'evaluation', 'golden', 'retrieval', 'glossary', 'activity'])
    expect(createInitialState('dark')).toMatchObject({
      view: 'inventory', theme: 'dark', modalStack: [],
      goldenCatalog: { cases: [], skips: [], comparison: { state: 'unavailable' } },
    })
  })

  it('starts Sync with all releases and all scopes selected', () => {
    expect(createInitialState('dark')).toMatchObject({ syncScope: 'all-releases', syncHistoryScope: 'all' })
  })

  it('reads a direct glossary hash route without changing the selected term state', () => {
    expect(routeFromHash('#/glossary')).toBe('glossary')
    expect(routeFromHash('#/glossary?term=DDA')).toBe('glossary')
    expect(routeFromHash('#/%')).toBe('%')
    expect(routeFromHash('#/glossary/extra')).toBe('glossary/extra')
  })

  it('opens and closes only the top modal without mutating prior state', () => {
    const initial = createInitialState('dark')
    const withHelp = openModal(initial, { id: 'help', triggerId: 'help-trigger' })
    const withReference = openModal(withHelp, { id: 'reference', referenceId: 'manifest' })

    expect(withReference.modalStack.map(modal => modal.id)).toEqual(['help', 'reference'])
    expect(closeTopModal(withReference).modalStack).toEqual(withHelp.modalStack)
    expect(initial.modalStack).toEqual([])
  })

  it('recognizes Ctrl/Cmd+K and rejects unrelated key combinations', () => {
    expect(isInventorySearchShortcut({ key: 'k', metaKey: true, ctrlKey: false })).toBe(true)
    expect(isInventorySearchShortcut({ key: 'K', metaKey: false, ctrlKey: true })).toBe(true)
    expect(isInventorySearchShortcut({ key: 'k', metaKey: false, ctrlKey: false })).toBe(false)
    expect(isInventorySearchShortcut({ key: 'j', metaKey: true, ctrlKey: false })).toBe(false)
  })
})
