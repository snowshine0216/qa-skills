import { describe, expect, it, vi } from 'vitest'
import { createReviewCenterController } from '../static/reviewCenterController.js'

const artifact = { artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'needs-review', title: 'Proposal one', review: { status: 'needs-review' } }
const initial = () => ({
  artifacts: [artifact], feedback: [], journey: [], summary: {}, reviewCenter: { queue: [artifact], feedback: [], decisions: [] },
  modalStack: [], reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' } },
})

describe('Review Center action dialog controller', () => {
  it('keeps confirmation disabled for blank comments without calling the mutation API', async () => {
    let state = initial()
    const api = { preview: vi.fn(async () => artifact), reviewArtifact: vi.fn() }
    const controller = createReviewCenterController({
      api, getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { getElementById: vi.fn(() => null), querySelector: vi.fn(() => null) }, randomUUID: () => 'request-1',
    })

    await controller.openActionDialog({ id: 'approve-trigger' }, 'proposal:one', 'approve')
    await controller.confirmAction()

    expect(api.reviewArtifact).not.toHaveBeenCalled()
    expect(state.modalStack.at(-1)).toMatchObject({
      id: 'review-action', action: 'approve', resulting_status: 'Needs process', comment: '', error: 'A comment is required.', submitting: false,
    })
  })

  it('keeps a stale response in the dialog with the entered comment', async () => {
    let state = initial()
    const api = { preview: vi.fn(async () => artifact), reviewArtifact: vi.fn(async () => { throw Object.assign(new Error('Artifact status is stale'), { code: 'REVIEW_STALE' }) }) }
    const controller = createReviewCenterController({
      api, getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { getElementById: vi.fn(() => null), querySelector: vi.fn(() => null) }, randomUUID: () => 'request-1',
    })

    await controller.openActionDialog({ id: 'approve-trigger' }, 'proposal:one', 'approve')
    controller.updateComment('Reviewed against the latest evidence.')
    await controller.confirmAction()

    expect(api.reviewArtifact).toHaveBeenCalledWith('proposal:one', expect.objectContaining({ comment: 'Reviewed against the latest evidence.', expected_version: 3 }))
    expect(state.modalStack.at(-1)).toMatchObject({ id: 'review-action', comment: 'Reviewed against the latest evidence.', error: 'Artifact status is stale', submitting: false })
  })

  it('refreshes every Review Center projection after a durable action succeeds', async () => {
    let state = initial()
    const api = {
      preview: vi.fn(async () => artifact), reviewArtifact: vi.fn(async () => ({ event: { event_id: 'decision-1' } })),
      artifacts: vi.fn(async () => ({ artifacts: [{ ...artifact, status: 'needs-process' }] })),
      reviewCenter: vi.fn(async () => ({ queue: [], feedback: [], decisions: [{ event_id: 'decision-1' }], counts: {}, attention_count: 0 })),
      feedback: vi.fn(async () => ({ events: [{ event_id: 'feedback-1' }] })), journey: vi.fn(async () => ({ events: [{ event_id: 'journey-1' }] })),
      summary: vi.fn(async () => ({ counts: { attention_count: 0 } })),
    }
    const controller = createReviewCenterController({
      api, getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { getElementById: vi.fn(() => null), querySelector: vi.fn(() => null) }, randomUUID: () => 'request-1',
    })

    await controller.openActionDialog({ id: 'approve-trigger' }, 'proposal:one', 'approve')
    controller.updateComment('Approved with traceable evidence.')
    await controller.confirmAction()

    expect(state).toMatchObject({ artifacts: [{ status: 'needs-process' }], feedback: [{ event_id: 'feedback-1' }], journey: [{ event_id: 'journey-1' }], summary: { counts: { attention_count: 0 } }, reviewCenter: { decisions: [{ event_id: 'decision-1' }] }, modalStack: [] })
    expect(api.reviewCenter).toHaveBeenCalledTimes(1)
  })
})
