// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiFixture = ({ summary = { roots: { knowledge_display_root: 'knowledge/' } }, releases = { releases: [] } } = {}) => ({
  summary: async () => summary,
  releases: async () => releases,
  artifacts: async () => ({ artifacts: [{ artifact_id: 'article-1', title: 'Inventory article', category: 'domain', status: 'processed', updated_at: '2026-08-06' }] }),
  evalRuns: async () => ({ runs: [], state: 'not-run', diagnostics: [] }),
  evaluationJobs: async () => ({ jobs: [] }),
  evaluationSuites: async () => ({ suites: [], cases: [] }),
  evaluationDrafts: async () => ({ drafts: [] }),
  evaluationReplays: async () => ({ jobs: [] }),
  evaluationPromotions: async () => ({ promotions: [] }),
  feedback: async () => ({ events: [] }),
  syncRuns: async () => ({ runs: [] }),
  reviewBundles: async () => ({ bundles: [] }),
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
})
