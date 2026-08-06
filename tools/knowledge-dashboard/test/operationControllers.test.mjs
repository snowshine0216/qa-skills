import { describe, expect, it, vi } from 'vitest'
import { createDashboardJobsController, selectCurrentRetrievalRun } from '../static/dashboardJobsController.js'
import { createGovernanceController } from '../static/governanceController.js'
import { createArtifactModalController } from '../static/artifactModalController.js'
import { clearOperationError, runOwnedOperation, setOperationError } from '../static/operationState.js'
import { createSupportModalController } from '../static/supportModalController.js'

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const harness = initial => {
  let state = initial
  return {
    getState: () => state,
    setState: next => { state = next },
    draw: vi.fn(),
  }
}

describe('operation error lifecycle', () => {
  it('selects retrieval-all or a single retrieval suite without using historical mixed evidence', () => {
    const runs = [
      { run_id: 'legacy', suite: 'all', 'legacy-mixed': true, current_retrieval: false },
      { run_id: 'phase0', suite: 'phase0', current_retrieval: true },
      { run_id: 'aggregate', suite: 'retrieval-all', current_retrieval: true },
    ]

    expect(selectCurrentRetrievalRun(runs)).toMatchObject({ run_id: 'aggregate' })
    expect(selectCurrentRetrievalRun(runs.slice(0, 2))).toMatchObject({ run_id: 'phase0' })
    expect(selectCurrentRetrievalRun(runs.slice(0, 1))).toBeNull()
  })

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

  it('preserves a newer dashboard job failure when an older request succeeds', async () => {
    const selected = deferred()
    const context = harness({ error: '', errorSource: '', syncScan: null, selectedSync: null })
    const controller = createDashboardJobsController({
      api: {
        syncRun: vi.fn(() => selected.promise),
        syncScan: vi.fn().mockRejectedValue(new Error('newer scan failure')),
      },
      ...context,
    })

    const pendingSelection = controller.selectSyncRun('sync-1')
    await controller.scanSync()
    expect(context.getState()).toMatchObject({ error: 'newer scan failure', errorSource: 'jobs:sync-scan' })

    selected.resolve({ run_id: 'sync-1', status: 'completed' })
    await pendingSelection

    expect(context.getState()).toMatchObject({
      error: 'newer scan failure', errorSource: 'jobs:sync-scan', selectedSync: { run_id: 'sync-1' },
    })
  })

  it('preserves a newer failure when an app operation succeeds', async () => {
    const retrieval = deferred()
    const context = harness({ error: '', errorSource: '', retrieval: null })
    const pendingRetrieval = runOwnedOperation({
      source: 'app:retrieve',
      getState: context.getState,
      commit: context.setState,
      load: () => retrieval.promise,
      apply: (state, result) => ({ ...state, retrieval: result }),
    })
    context.setState(setOperationError(context.getState(), 'jobs:sync-scan', new Error('newer scan failure')))

    retrieval.resolve({ query: 'quality' })
    await pendingRetrieval

    expect(context.getState()).toMatchObject({
      error: 'newer scan failure', errorSource: 'jobs:sync-scan', retrieval: { query: 'quality' },
    })
  })

  it('clears artifact and support errors when their retries start', async () => {
    const artifact = deferred()
    const artifactContext = harness({
      error: 'artifact unavailable', errorSource: 'artifact:open', inventory: {}, modalStack: [],
    })
    const artifactController = createArtifactModalController({
      api: { preview: vi.fn(() => artifact.promise) }, ...artifactContext,
      activateModal: vi.fn(), randomUUID: () => 'request-1',
      document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })
    const pendingArtifact = artifactController.open({ id: 'artifact-trigger' }, 'artifact-1')
    expect(artifactContext.getState()).toMatchObject({ error: '', errorSource: '' })

    const reference = deferred()
    const supportContext = harness({ error: 'reference unavailable', errorSource: 'support:reference', modalStack: [] })
    const supportController = createSupportModalController({
      api: { reference: vi.fn(() => reference.promise) }, ...supportContext,
      activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })
    const pendingReference = supportController.showReference({ id: 'reference-trigger' }, 'reference-1')
    expect(supportContext.getState()).toMatchObject({ error: '', errorSource: '' })

    artifact.resolve({ artifact_id: 'artifact-1', status: 'draft' })
    reference.resolve({ reference_id: 'reference-1' })
    await Promise.all([pendingArtifact, pendingReference])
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
