// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialState, routeFromHash } from '../static/viewState.js'
import { render } from '../static/render.js'
import { syncRuns } from '../static/renderSync.js'
import { renderModal } from '../static/renderModal.js'
import { createGovernanceController } from '../static/governanceController.js'

const stateFor = (view, overrides = {}) => ({ ...createInitialState('dark'), view, ...overrides })

describe('knowledge dashboard route registry', () => {
  it('renders every discovered release once with truthful scoped history', () => {
    const runs = [
      { run_id: 'all-new', created_at: '2026-08-07T10:00:00Z', scope: 'all-releases', scope_label: 'All releases', total_targets: 3, completed_targets: 3, status: 'awaiting-review' },
      { run_id: 'release-new', created_at: '2026-08-07T09:00:00Z', scope: 'release', selected_release: '26.08', scope_label: '26.08', total_targets: 2, completed_targets: 2, status: 'partial' },
      { run_id: 'legacy-all', created_at: '2026-08-07T08:00:00Z', scope: 'all-configured-sources', total_sources: 2, completed_sources: 2, status: 'awaiting-review' },
      { run_id: 'legacy-release', created_at: '2026-08-07T07:00:00Z', source_id: 'source-a', release: '26.07', status: 'failed' },
      { run_id: 'unknown-legacy', created_at: '2026-08-07T06:00:00Z', status: 'interrupted' },
    ]
    const output = syncRuns(stateFor('sync', {
      syncScope: 'all-releases', syncHistoryScope: 'all', syncScan: { configured_count: 3, changed: 2, unchanged: 1, releases: [{ release: '26.08' }, { release: '26.07' }] },
      syncRuns: runs, selectedSync: runs[0],
    }))

    expect(output).toContain('<option value="all-releases" selected>All releases</option>')
    expect(output).toContain('<option value="26.08">26.08</option>')
    expect(output).toContain('<option value="26.07">26.07</option>')
    expect(output.match(/id="sync-scope"[^>]*>[\s\S]*?<\/select>/)?.[0].match(/<option value="26\.08">/g)).toHaveLength(1)
    expect(output).toContain('Sync all releases')
    expect(output).toContain('All scopes')
    expect(output.match(/class="sync-run-row/g)).toHaveLength(5)
    expect(output).not.toContain('0/0 sources')
    expect(output).toContain('class="badge scope-badge')
    expect(output).toContain('class="badge good')
  })

  it('changes the action label for a selected release', () => {
    expect(syncRuns(stateFor('sync', { syncScope: '26.08', syncHistoryScope: 'all', syncScan: { releases: [{ release: '26.08' }] } }))).toContain('Sync 26.08')
  })

  it('renders a schema-v4 target status and only exposes eligible parent recovery', () => {
    const target = {
      target_key: 'source-a::26.08', source_id: 'source-a', release: '26.08', title: 'Release evidence',
      status: 'failed', retry_eligible: true, resume_eligible: false, produced_artifacts: [],
    }
    const run = { run_id: 'v4-failed', status: 'failed', recovery: { retry_eligible: true, resume_eligible: false }, target_results: [target] }
    const detail = renderModal(stateFor('sync', { modalStack: [{ id: 'sync-item', item: target, run }] }))
    const exhausted = syncRuns(stateFor('sync', {
      syncRuns: [{ ...run, run_id: 'exhausted', recovery: { retry_eligible: false, resume_eligible: false } }],
      selectedSync: { ...run, run_id: 'exhausted', recovery: { retry_eligible: false, resume_eligible: false } },
    }))

    expect(detail).toContain('release 26.08 · failed')
    expect(detail).toContain('Result state</span><strong>failed')
    expect(detail).not.toContain('undefined')
    expect(exhausted).not.toContain('Retry failed items')
  })

  it('keeps Help provenance absolute while Inventory uses its display root', () => {
    const output = renderModal(stateFor('inventory', {
      summary: { roots: { knowledge_root: '/repo/main/knowledge', knowledge_display_root: 'knowledge/' } },
      modalStack: [{ id: 'help' }],
    }))

    expect(output).toContain('/repo/main/knowledge')
    expect(output).not.toContain('Reads operator-facing artifacts from <code>knowledge/</code>')
  })

  it('labels and renders the Glossary destination', () => {
    const output = render(stateFor('glossary', {
      glossary: { application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] },
    }))

    expect(output).toContain('data-view="glossary"')
    expect(output).toContain('>Glossary</button>')
    expect(output).toContain('<h1>Company glossary</h1>')
  })

  it('renders escaped legacy Retrieval feedback with its exact snapshot limitation', () => {
    const output = render(stateFor('retrieval', {
      retrieval: { query: 'query <unsafe>', limit: 5, results: [] },
      retrievalFeedback: [{ event_id: 'feedback:legacy', query: 'query <unsafe>', reviewer: 'operator', note: '<note>', created_at: '2026-08-07T00:00:00.000Z', selected_result: null, legacy: true, limitation: 'Selected-result snapshot was not recorded for this legacy feedback' }],
    }))

    expect(output).toContain('Selected-result snapshot was not recorded for this legacy feedback')
    expect(output).toContain('aria-expanded="false"')
    expect(output).toContain('&lt;note&gt;')
    expect(output).not.toContain('<note>')
  })

  it('preserves direct glossary reload state and targets mutation actions at the selected term', () => {
    expect(routeFromHash('#/glossary')).toBe('glossary')
    const output = render(stateFor('glossary', {
      glossary: { application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] },
    }))

    expect(output).toContain('data-action="glossary-update" data-abbreviation="DDA"')
    expect(output).toContain('data-action="glossary-archive" data-abbreviation="DDA"')
    expect(output).not.toContain('data-abbreviation="OTHER"')
  })

  it('reports an explicit diagnostic for an unknown route', () => {
    const output = render(stateFor('not-a-route'))

    expect(output).toContain('Unknown dashboard route: not-a-route')
    expect(output).not.toContain('<h1>Knowledge inventory</h1>')
  })

  it('loads the real app on a direct glossary hash route', async () => {
    const api = {
      summary: async () => ({}), releases: async () => ({}),
      artifacts: async () => ({ artifacts: [] }), evalRuns: async () => ({ runs: [], state: 'not-run', diagnostics: [] }),
      evaluationJobs: async () => ({ jobs: [] }), evaluationSuites: async () => ({ suites: [], cases: [] }),
      evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: async () => ({ promotions: [] }), feedback: async () => ({ events: [] }),
      syncRuns: async () => ({ runs: [] }), reviewBundles: async () => ({ bundles: [] }),
      glossary: async () => ({ digest: 'sha256:glossary', application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] }),
      journey: async () => ({ events: [] }), syncScan: async () => ({ configured_count: 0 }),
      goldenPlans: async () => ({ cases: [], skips: [], comparison: { state: 'unavailable' } }),
    }
    vi.resetModules()
    vi.doMock('../static/api.js', () => ({ api }))
    window.location.hash = '#/glossary'
    document.body.innerHTML = '<div id="app"></div>'

    await import('../static/app.js')
    await vi.waitFor(() => expect(document.querySelector('[data-view-panel="glossary"]')).not.toBeNull())
    expect(document.querySelector('h1')?.textContent).toBe('Company glossary')
    expect(document.querySelector('tbody')?.textContent).toContain('DDA')
  })

  it('passes the selected DDA term into the Glossary mutation API flow', async () => {
    let state = {
      error: '', errorSource: '', glossary: { digest: 'sha256:old', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance' }] },
      glossaryDraft: {}, glossaryPreview: { digest: 'sha256:preview' }, journey: [], bundles: [], selectedBundle: null,
    }
    const api = {
      mutateGlossary: vi.fn().mockResolvedValue({ digest: 'sha256:new', entries: [] }),
      journey: vi.fn().mockResolvedValue({ events: [] }), reviewBundles: vi.fn().mockResolvedValue({ bundles: [] }),
    }
    const controller = createGovernanceController({ api, getState: () => state, setState: next => { state = next }, draw: vi.fn(), document: { querySelector: () => ({ value: '' }) } })

    controller.chooseGlossaryAction('update', 'DDA')
    await controller.saveGlossary()

    expect(api.mutateGlossary).toHaveBeenCalledWith(expect.objectContaining({ action: 'update', abbreviation: 'DDA', expansion: 'data-driven assurance' }))
  })
})
