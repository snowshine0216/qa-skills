// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiFixture = ({ summary = { roots: { knowledge_display_root: 'knowledge/' } }, releases = { releases: [] } } = {}) => ({
  summary: async () => summary,
  releases: async () => releases,
  artifacts: async () => ({ artifacts: [{ artifact_id: 'article-1', digest: 'sha256:article-1', version: 1, title: 'Inventory article', category: 'domain', status: 'needs-review', updated_at: '2026-08-06', review: { status: 'needs-review', projected_status: 'needs-review', expected_version: 1, current: true, available_actions: ['approve', 'request-changes', 'reject'] } }] }),
  preview: async () => ({ artifact_id: 'article-1', digest: 'sha256:article-1', version: 1, status: 'needs-review', title: 'Inventory article', content: 'Exact article content', category: 'domain', path: 'knowledge/article.md', source: 'Repository', review: { status: 'needs-review', projected_status: 'needs-review', expected_version: 1, current: true, available_actions: ['approve', 'request-changes', 'reject'] } }),
  reviewArtifact: async () => ({ event: { event_id: 'review-1' } }),
  promoteArtifact: async () => ({ event: { event_id: 'promotion-1' } }),
  artifactFeedback: async () => ({ event: { event_id: 'feedback-1' } }),
  evalRuns: async () => ({ runs: [], state: 'not-run', diagnostics: [] }),
  evaluationJobs: async () => ({ jobs: [] }),
  evaluationSuites: async () => ({ suites: [], cases: [] }),
  evaluationDrafts: async () => ({ drafts: [] }),
  evaluationReplays: async () => ({ jobs: [] }),
  evaluationPromotions: async () => ({ promotions: [] }),
  feedback: async () => ({ events: [] }),
  syncRuns: async () => ({ runs: [] }),
  reviewBundles: async () => ({ bundles: [] }),
  reviewCenter: async () => ({ queue: [{ artifact_id: 'article-1', artifact_digest: 'sha256:article-1', title: 'Inventory article', visible_status: 'Needs review', kind: 'domain', source_path: 'knowledge/article.md', projected_status: 'needs-review', expected_version: 1, available_actions: ['approve', 'request-changes', 'reject'], feedback_allowed: true, current: true }], feedback: [], decisions: [], counts: { 'Needs review': 1 }, attention_count: 1 }),
  glossary: async () => ({ digest: 'sha256:glossary', entries: [] }),
  journey: async () => ({ events: [] }),
  syncScan: async () => ({ configured_count: 0 }),
  goldenPlans: async () => ({ cases: [], skips: [], comparison: { state: 'unavailable' } }),
})

const loadApp = async api => {
  vi.resetModules()
  vi.doMock('../static/api.js', () => ({ api }))
  document.body.innerHTML = '<div id="app"></div>'
  return import('../static/app.js')
}

describe('dashboard startup', () => {
  beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear() })

  it('renders inventory articles with a warning when promotion history is unavailable', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => { throw new Error('EVALUATION_PERSISTENCE_FAILED') }
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Inventory article'))
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('evaluationPromotions: EVALUATION_PERSISTENCE_FAILED')
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('count complete')
    expect(document.querySelector('#knowledge-ops-console').textContent).not.toMatch(/inventory count is degraded|degraded\/incomplete/i)
    expect(document.querySelector('[data-action="retry-diagnostics"]')).not.toBeNull()
    expect(document.querySelector('.error')).toBeNull()
  })

  it('keeps Home inventory visible and retries a malformed glossary read', async () => {
    const api = apiFixture()
    let attempts = 0
    api.glossary = async () => {
      attempts += 1
      return attempts === 1 ? { digest: 'malformed', entries: null } : { digest: 'sha256:recovered', entries: [] }
    }
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Inventory article'))
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('glossary: Invalid glossary response shape')
    expect(document.querySelector('[data-action="retry-diagnostics"]')).not.toBeNull()
    expect(document.querySelector('.error')).toBeNull()

    document.querySelector('[data-action="retry-diagnostics"]').click()

    await vi.waitFor(() => expect(document.querySelector('[data-action="retry-diagnostics"]')).toBeNull())
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('Inventory article')
    expect(document.querySelector('[data-action="retry-diagnostics"]')).toBeNull()
    expect(attempts).toBe(2)
  })

  it('renders inventory articles with degraded-data diagnostics when summary and release reads fail', async () => {
    const api = apiFixture()
    api.summary = async () => { throw new Error('SUMMARY_UNAVAILABLE') }
    api.releases = async () => { throw new Error('RELEASE_UNAVAILABLE') }
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Inventory article'))
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('summary: SUMMARY_UNAVAILABLE')
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('releases: RELEASE_UNAVAILABLE')
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('count complete')
    expect(document.querySelector('#knowledge-ops-console').textContent).not.toMatch(/inventory count is degraded|degraded\/incomplete/i)
    expect(document.querySelector('.error')).toBeNull()
  })

  it('retries failed diagnostics from the visible Home action without hiding inventory', async () => {
    const api = apiFixture()
    let attempts = 0
    api.evaluationPromotions = async () => {
      attempts += 1
      if (attempts === 1) throw new Error('EVALUATION_PERSISTENCE_FAILED')
      return { promotions: [] }
    }
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('[data-action="retry-diagnostics"]')).not.toBeNull())
    document.querySelector('[data-action="retry-diagnostics"]').click()

    await vi.waitFor(() => expect(document.querySelector('[data-action="retry-diagnostics"]')).toBeNull())
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('Inventory article')
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('count complete')
    expect(document.querySelector('[data-action="retry-diagnostics"]')).toBeNull()
    expect(attempts).toBe(2)
  })

  it('renders promotion record diagnostics in Evaluations without degrading Inventory', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => ({
      promotions: [],
      diagnostics: [{ promotion_id: 'broken-promotion', code: 'INVALID_PERSISTED_PROMOTION', message: 'digest mismatch' }],
    })
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('count complete'))
    expect(document.querySelector('#knowledge-ops-console').textContent).not.toMatch(/inventory count is degraded|degraded\/incomplete/i)

    window.location.hash = '#/evaluation'

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Promotion record diagnostics'))
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('INVALID_PERSISTED_PROMOTION')
  })

  it('updates the loaded dashboard when the browser hash changes to glossary', async () => {
    window.location.hash = '#/inventory'
    await loadApp(apiFixture())

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Inventory article'))

    window.location.hash = '#/glossary'

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console h1')?.textContent).toBe('Company glossary'))
    expect(sessionStorage.getItem('knowledge-ops-view')).toBe('glossary')
  })

  it('loads Review Center through direct hash navigation', async () => {
    window.location.hash = '#/review-center'
    await loadApp(apiFixture())

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Review Center'))
    expect(document.querySelector('[data-action="review-center-tab"]')).not.toBeNull()
    expect(document.querySelector('#main')?.dataset.viewPanel).toBe('review-center')
  })

  it('keeps inventory usable when Review Center startup is degraded', async () => {
    const api = apiFixture()
    api.reviewCenter = async () => { throw new Error('REVIEW_STATE_CORRUPT') }
    window.location.hash = '#/inventory'
    await loadApp(api)
    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('Inventory article'))
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('Review Center data is unavailable')
    expect(document.querySelector('[data-action="close-error-banner"]')).not.toBeNull()

    document.querySelector('[data-action="close-error-banner"]').click()
    expect(document.querySelector('[data-action="close-error-banner"]')).toBeNull()
    expect(document.querySelector('#knowledge-ops-console').textContent).toContain('Inventory article')
  })

  it('focuses the stable Queue tab after a successful Review Center action', async () => {
    const api = apiFixture()
    api.reviewArtifact = vi.fn(async () => ({ event: { event_id: 'review-1' } }))
    window.location.hash = '#/review-center'
    await loadApp(api)
    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')).not.toBeNull())

    document.querySelector('[data-action="review-center-expand"]').click()
    await vi.waitFor(() => expect(document.querySelector('[data-action="review-center-expand"]')?.getAttribute('aria-expanded')).toBe('true'))
    const rationale = document.querySelector('textarea[data-action="inline-review-action"]')
    rationale.value = 'Approve against the source evidence.'
    rationale.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')?.disabled).toBe(false))
    document.querySelector('[data-review-action="approve"]').click()

    await vi.waitFor(() => expect(api.reviewArtifact).toHaveBeenCalledTimes(1))
    expect(document.querySelector('.review-action-dialog')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('#review-center-tab-queue')))
    expect(api.reviewArtifact).toHaveBeenCalledWith('article-1', {
      action: 'approve', actor: 'local-operator', comment: 'Approve against the source evidence.',
      expected_digest: 'sha256:article-1', expected_status: 'needs-review', expected_version: 1,
      request_id: expect.any(String),
    })
  })

  it('extracts Review Center startup and DOM bindings from the application shell', async () => {
    const [{ readFile }, { resolve }] = await Promise.all([import('node:fs/promises'), import('node:path')])
    const root = resolve(import.meta.dirname, '..', 'static')
    const [app, bindings] = await Promise.all([readFile(resolve(root, 'app.js'), 'utf8'), readFile(resolve(root, 'reviewCenterBindings.js'), 'utf8')])
    expect(app).toContain("from './reviewCenterBindings.js'")
    expect(bindings).toContain('bindReviewCenter')
    expect(bindings).toContain('loadReviewCenter')
    expect(app).not.toContain("action === 'review-center-action'")
    expect(app).not.toContain("inputId === 'review-action-comment'")
    expect(app).not.toContain("id === 'review-action'")
  })

  it('preserves concurrent Golden Plan and Review Center startup reads', async () => {
    let resolveGolden
    let resolveReviewCenter
    const api = apiFixture()
    api.goldenPlans = () => new Promise(resolve => { resolveGolden = resolve })
    api.reviewCenter = () => new Promise(resolve => { resolveReviewCenter = resolve })
    await loadApp(api)

    resolveGolden({ cases: [{ case_id: 'GOLDEN-1', status: 'approved', source_kind: 'xmindmark' }], skips: [], comparison: { state: 'ready' } })
    await Promise.resolve()
    resolveReviewCenter({ queue: [], feedback: [], decisions: [], counts: {}, attention_count: 0 })

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')).not.toBeNull())
    document.querySelector('[data-view="golden"]').click()
    expect(document.querySelector('.golden-plan-row')).not.toBeNull()
    expect(document.querySelector('.golden-plan-row').textContent).toContain('GOLDEN-1')
    document.querySelector('[data-view="review-center"]').click()
    expect(document.querySelector('#review-center-heading')).not.toBeNull()
  })

  it('retains inventory-search focus and selection when optional startup data commits after ready', async () => {
    let rejectSummary
    const api = apiFixture()
    api.summary = () => new Promise((resolve, reject) => { rejectSummary = reject })
    window.location.hash = '#/inventory'
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('#inventory-search')).not.toBeNull())
    const search = document.querySelector('#inventory-search')
    search.value = 'Inventory article'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    const committedSearch = document.querySelector('#inventory-search')
    committedSearch.focus()
    committedSearch.setSelectionRange(2, 9)

    rejectSummary(new Error('SUMMARY_LATE_FAILURE'))

    await vi.waitFor(() => expect(document.querySelector('#knowledge-ops-console')?.textContent).toContain('summary: SUMMARY_LATE_FAILURE'))
    const refreshedSearch = document.querySelector('#inventory-search')
    expect(document.activeElement).toBe(refreshedSearch)
    expect([refreshedSearch.selectionStart, refreshedSearch.selectionEnd]).toEqual([2, 9])
  })

  it('locks a direct Review Center action while its request is submitting', async () => {
    window.location.hash = '#/review-center'
    let completeReview
    const api = apiFixture()
    api.reviewArtifact = vi.fn(() => new Promise(resolve => { completeReview = resolve }))
    window.scrollTo = vi.fn()
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')).not.toBeNull())
    document.querySelector('[data-action="review-center-expand"]').click()
    await vi.waitFor(() => expect(document.querySelector('[data-action="review-center-expand"]')?.getAttribute('aria-expanded')).toBe('true'))
    const rationale = document.querySelector('textarea[data-action="inline-review-action"]')
    rationale.value = 'Approve after source review.'
    rationale.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')?.disabled).toBe(false))
    document.querySelector('[data-review-action="approve"]').click()
    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')?.disabled).toBe(true))

    document.querySelector('textarea[data-action="inline-review-action"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(document.querySelector('.review-action-dialog')).toBeNull()
    expect(document.querySelector('[data-review-action="approve"]')?.disabled).toBe(true)
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Submitting durable review action')
    completeReview({ event: { event_id: 'review-1' } })
    await vi.waitFor(() => expect(api.reviewArtifact).toHaveBeenCalledTimes(1))
  })

  it('retains Inventory modal ownership while an inline attempt is pending', async () => {
    let completeReview
    const api = apiFixture()
    api.reviewArtifact = vi.fn(() => new Promise(resolve => { completeReview = resolve }))
    window.location.hash = '#/inventory'
    await loadApp(api)

    await vi.waitFor(() => expect(document.querySelector('[data-action="open-artifact"]')).not.toBeNull())
    document.querySelector('[data-action="open-artifact"]').click()
    await vi.waitFor(() => expect(document.querySelector('#inventory-review-rationale')).not.toBeNull())
    const rationale = document.querySelector('#inventory-review-rationale')
    rationale.value = 'Approve without losing this dialog.'
    rationale.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('[data-review-action="approve"]')?.disabled).toBe(false))
    document.querySelector('[data-review-action="approve"]').click()
    await vi.waitFor(() => expect(document.querySelector('[data-action="close-modal"]')?.disabled).toBe(true))

    rationale.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.artifact-dialog')).not.toBeNull()
    expect(document.querySelector('#inventory-review-rationale')?.value).toBe('Approve without losing this dialog.')

    completeReview({ event: { event_id: 'review-1' } })
    await vi.waitFor(() => expect(document.querySelector('[data-action="close-modal"]')?.disabled).toBe(false))
    document.querySelector('#inventory-review-rationale').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.artifact-dialog')).toBeNull())
  })
})
