import { describe, expect, it, vi } from 'vitest'
import { createDashboardJobsController } from '../static/dashboardJobsController.js'
import { createGovernanceController } from '../static/governanceController.js'
import { clearOperationError, setOperationError } from '../static/operationState.js'

const harness = initial => {
  let state = initial
  return {
    getState: () => state,
    setState: next => { state = next },
    draw: vi.fn(),
  }
}

describe('operation error lifecycle', () => {
  it('allows only the owning operation to clear an error', () => {
    const state = setOperationError({ error: '', errorSource: '', message: 'keep this' }, 'jobs:sync-scan', new Error('scan failure'))
    const unrelated = clearOperationError(state, 'jobs:evaluation-refresh')
    const recovered = clearOperationError(unrelated, 'jobs:sync-scan')

    expect(state).toMatchObject({ error: 'scan failure', errorSource: 'jobs:sync-scan', message: 'keep this' })
    expect(unrelated).toBe(state)
    expect(recovered).toEqual({ error: '', errorSource: '', message: 'keep this' })
    expect(recovered).not.toBe(state)
  })

  it('preserves a dashboard job failure across unrelated success and clears its retry', async () => {
    const context = harness({ error: '', errorSource: '', syncScan: null, selectedSync: null })
    const api = {
      syncScan: vi.fn()
        .mockRejectedValueOnce(new Error('scan unavailable'))
        .mockResolvedValueOnce({ configured_count: 2 }),
      syncRun: vi.fn().mockResolvedValue({ run_id: 'sync-1', status: 'completed' }),
    }
    const controller = createDashboardJobsController({ api, ...context })

    await controller.scanSync()
    expect(context.getState()).toMatchObject({ error: 'scan unavailable', errorSource: 'jobs:sync-scan' })
    await controller.selectSyncRun('sync-1')
    expect(context.getState()).toMatchObject({ error: 'scan unavailable', errorSource: 'jobs:sync-scan', selectedSync: { run_id: 'sync-1' } })
    await controller.scanSync()
    expect(context.getState()).toMatchObject({ error: '', errorSource: '', syncScan: { configured_count: 2 } })
  })

  it('preserves a governance failure across local and unrelated success and clears its retry', async () => {
    const bundle = { bundle_id: 'bundle-1', bundle_digest: 'sha256:bundle' }
    const context = harness({
      error: '', errorSource: '', glossary: { digest: 'sha256:old', entries: [] }, glossaryDraft: {}, glossaryPreview: null,
      selectedBundle: bundle, bundles: [bundle], reviewReason: '', journey: [],
    })
    const api = {
      previewGlossary: vi.fn()
        .mockRejectedValueOnce(new Error('preview unavailable'))
        .mockResolvedValueOnce({ application_state: 'pending-apply', digest: 'sha256:new' }),
      decideBundle: vi.fn().mockResolvedValue({ bundle: { ...bundle, decision_state: 'approved' } }),
      journey: vi.fn().mockResolvedValue({ events: [{ type: 'bundle.reviewed' }] }),
    }
    const fields = {
      '#glossary-action': { value: 'insert' }, '#glossary-abbreviation': { value: 'QA' },
      '#glossary-expansion': { value: 'quality assurance' }, '#glossary-reason': { value: 'clarify' },
    }
    const controller = createGovernanceController({ api, ...context, document: { querySelector: selector => fields[selector] } })

    await controller.previewGlossary()
    expect(context.getState()).toMatchObject({ error: 'preview unavailable', errorSource: 'governance:glossary-preview' })
    controller.chooseGlossaryAction('insert', '')
    expect(context.getState()).toMatchObject({ error: 'preview unavailable', errorSource: 'governance:glossary-preview' })
    await controller.decideBundle('approve')
    expect(context.getState()).toMatchObject({ error: 'preview unavailable', errorSource: 'governance:glossary-preview' })
    await controller.previewGlossary()
    expect(context.getState()).toMatchObject({ error: '', errorSource: '', glossaryPreview: { digest: 'sha256:new' } })
  })
})
