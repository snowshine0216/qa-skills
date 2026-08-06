// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialState, routeFromHash } from '../static/viewState.js'
import { render } from '../static/render.js'
import { createGovernanceController } from '../static/governanceController.js'

const stateFor = (view, overrides = {}) => ({ ...createInitialState('dark'), view, ...overrides })

describe('knowledge dashboard route registry', () => {
  it('labels and renders the Glossary destination', () => {
    const output = render(stateFor('glossary', {
      glossary: { application_state: 'pending-apply', entries: [{ abbreviation: 'DDA', expansion: 'data-driven assurance', version: 1, status: 'active' }] },
    }))

    expect(output).toContain('data-view="glossary"')
    expect(output).toContain('>Glossary</button>')
    expect(output).toContain('<h1>Company glossary</h1>')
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
