import { describe, expect, it, vi } from 'vitest'
import { createDashboardJobsController } from '../static/dashboardJobsController.js'
import { createGovernanceController } from '../static/governanceController.js'
import { clearOperationError } from '../static/operationState.js'

const harness = initial => {
  let state = initial
  return {
    getState: () => state,
    setState: next => { state = next },
    draw: vi.fn(),
  }
}

describe('operation error lifecycle', () => {
  it('clears errors immutably', () => {
    const state = { error: 'stale failure', message: 'keep this' }
    const next = clearOperationError(state)

    expect(next).toEqual({ error: '', message: 'keep this' })
    expect(next).not.toBe(state)
    expect(state.error).toBe('stale failure')
  })

  it('clears a failed dashboard job error after its successful retry', async () => {
    const context = harness({ error: '', syncScan: null })
    const api = {
      syncScan: vi.fn()
        .mockRejectedValueOnce(new Error('scan unavailable'))
        .mockResolvedValueOnce({ configured_count: 2 }),
    }
    const controller = createDashboardJobsController({ api, ...context })

    await controller.scanSync()
    expect(context.getState().error).toBe('scan unavailable')
    await controller.scanSync()
    expect(context.getState()).toMatchObject({ error: '', syncScan: { configured_count: 2 } })
  })

  it('clears a failed governance error after its successful retry', async () => {
    const context = harness({
      error: '', glossary: { digest: 'sha256:old', entries: [] }, glossaryDraft: {}, glossaryPreview: null,
    })
    const api = {
      previewGlossary: vi.fn()
        .mockRejectedValueOnce(new Error('preview unavailable'))
        .mockResolvedValueOnce({ application_state: 'pending-apply', digest: 'sha256:new' }),
    }
    const fields = {
      '#glossary-action': { value: 'insert' }, '#glossary-abbreviation': { value: 'QA' },
      '#glossary-expansion': { value: 'quality assurance' }, '#glossary-reason': { value: 'clarify' },
    }
    const controller = createGovernanceController({ api, ...context, document: { querySelector: selector => fields[selector] } })

    await controller.previewGlossary()
    expect(context.getState().error).toBe('preview unavailable')
    await controller.previewGlossary()
    expect(context.getState()).toMatchObject({ error: '', glossaryPreview: { digest: 'sha256:new' } })
  })
})
