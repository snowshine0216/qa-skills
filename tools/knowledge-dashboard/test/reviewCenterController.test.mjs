import { describe, expect, it, vi } from 'vitest'
import { createReviewCenterController } from '../static/reviewCenterController.js'

const artifact = { artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'needs-review', title: 'Proposal one', review: { status: 'needs-review' } }
const initial = () => ({
  artifacts: [artifact], feedback: [], journey: [], summary: {}, reviewCenter: { queue: [artifact], feedback: [], decisions: [] },
  modalStack: [], reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' } },
})
const actions = Object.freeze([
  ['promote', 'promoteArtifact'], ['approve', 'reviewArtifact'], ['request-changes', 'reviewArtifact'], ['reject', 'reviewArtifact'], ['feedback', 'artifactFeedback'],
])
const rejectedActions = Object.freeze([
  ['promote', 'promoteArtifact', 'Promotion status is stale', 'PROMOTION_STALE', { actor: 'local-operator', comment: 'Evidence remains valid after recheck.', expected_digest: 'sha256:one', expected_version: 3, request_id: 'request-1' }],
  ['approve', 'reviewArtifact', 'Artifact status is stale', 'REVIEW_STALE', { action: 'approve', actor: 'local-operator', comment: 'Evidence remains valid after recheck.', expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3, request_id: 'request-1' }],
  ['request-changes', 'reviewArtifact', 'Review state changed', 'REVIEW_STALE', { action: 'request-changes', actor: 'local-operator', comment: 'Evidence remains valid after recheck.', expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3, request_id: 'request-1' }],
  ['reject', 'reviewArtifact', 'Artifact digest is stale', 'REVIEW_STALE', { action: 'reject', actor: 'local-operator', comment: 'Evidence remains valid after recheck.', expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3, request_id: 'request-1' }],
  ['feedback', 'artifactFeedback', 'Artifact digest is stale', 'FEEDBACK_STALE', { request_id: 'request-1', artifact_id: 'proposal:one', artifact_digest: 'sha256:one', reviewer: 'local-operator', note: 'Evidence remains valid after recheck.' }],
])
const deferred = () => {
  let resolve
  const promise = new Promise(next => { resolve = next })
  return { promise, resolve }
}
const successApi = () => ({
  preview: vi.fn(async () => artifact), reviewArtifact: vi.fn(async () => ({ event: { event_id: 'decision-1' } })),
  promoteArtifact: vi.fn(async () => ({ event: { event_id: 'decision-1' } })), artifactFeedback: vi.fn(async () => ({ event: { event_id: 'feedback-1' } })),
  artifacts: vi.fn(async () => ({ artifacts: [{ ...artifact, status: 'needs-process' }] })),
  reviewCenter: vi.fn(async () => ({ queue: [], feedback: [], decisions: [{ event_id: 'decision-1' }], counts: {}, attention_count: 0 })),
  feedback: vi.fn(async () => ({ events: [{ event_id: 'feedback-1' }] })), journey: vi.fn(async () => ({ events: [{ event_id: 'journey-1' }] })),
  summary: vi.fn(async () => ({ counts: { attention_count: 0 } })),
})
const controllerFor = (stateRef, api) => createReviewCenterController({
  api, getState: () => stateRef.current, setState: next => { stateRef.current = next }, draw: vi.fn(), activateModal: vi.fn(), deactivateModal: vi.fn(),
  document: { getElementById: vi.fn(() => null), querySelector: vi.fn(() => null) }, randomUUID: () => 'request-1',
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

  it('refreshes the retained artifact modal from the durable action artifact response', async () => {
    const stateRef = { current: {
      ...initial(),
      modalStack: [{ id: 'artifact', artifact, tab: 'review', feedbackSession: { requestId: 'feedback-1' }, triggerId: 'artifact-trigger' }],
    } }
    const review = { status: 'changes-requested', governable: true, available_actions: ['approve', 'retract-change-request', 'reject'] }
    const catalogArtifact = { ...artifact, status: 'needs-review', review: undefined }
    const api = {
      ...successApi(),
      reviewArtifact: vi.fn(async () => ({ event: { event_id: 'decision-1' }, review })),
      artifacts: vi.fn(async () => ({ artifacts: [catalogArtifact] })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.openActionDialog({ id: 'request-changes-trigger' }, 'proposal:one', 'request-changes')
    controller.updateComment('Clarify the edge case.')
    await controller.confirmAction()

    expect(stateRef.current.modalStack).toEqual([expect.objectContaining({
      id: 'artifact', artifact: expect.objectContaining({ status: 'changes-requested', review }), tab: 'review', triggerId: 'artifact-trigger',
    })])
  })

  it.each(actions)('submits %s through %s with the action-specific request and refreshes projections', async (action, method) => {
    const stateRef = { current: initial() }
    const api = successApi()
    const controller = controllerFor(stateRef, api)

    await controller.openActionDialog({ id: `${action}-trigger` }, 'proposal:one', action)
    controller.updateComment('  Checked against source evidence.  ')
    await controller.confirmAction()

    expect(api[method]).toHaveBeenCalledTimes(1)
    if (action === 'feedback') {
      expect(api.artifactFeedback).toHaveBeenCalledWith(expect.objectContaining({ artifact_id: 'proposal:one', artifact_digest: 'sha256:one', reviewer: 'local-operator', note: 'Checked against source evidence.' }))
    } else if (action === 'promote') {
      expect(api.promoteArtifact).toHaveBeenCalledWith('proposal:one', expect.objectContaining({ actor: 'local-operator', comment: 'Checked against source evidence.', expected_digest: 'sha256:one', expected_version: 3, request_id: 'request-1' }))
    } else {
      expect(api[method]).toHaveBeenCalledWith('proposal:one', expect.objectContaining({ action, comment: 'Checked against source evidence.', expected_digest: 'sha256:one', expected_version: 3 }))
    }
    expect(stateRef.current).toMatchObject({ modalStack: [], artifacts: [{ status: 'needs-process' }], reviewCenter: { decisions: [{ event_id: 'decision-1' }] }, feedback: [{ event_id: 'feedback-1' }], journey: [{ event_id: 'journey-1' }], summary: { counts: { attention_count: 0 } } })
    expect(api.artifacts).toHaveBeenCalledTimes(1)
    expect(api.reviewCenter).toHaveBeenCalledTimes(1)
    expect(api.feedback).toHaveBeenCalledTimes(1)
    expect(api.journey).toHaveBeenCalledTimes(1)
    expect(api.summary).toHaveBeenCalledTimes(1)
  })

  it.each(actions)('does not submit a whitespace-only %s comment', async (action) => {
    const stateRef = { current: initial() }
    const api = successApi()
    const controller = controllerFor(stateRef, api)

    await controller.openActionDialog({ id: `${action}-trigger` }, 'proposal:one', action)
    controller.updateComment('   ')
    await controller.confirmAction()

    expect(api.promoteArtifact).not.toHaveBeenCalled()
    expect(api.reviewArtifact).not.toHaveBeenCalled()
    expect(api.artifactFeedback).not.toHaveBeenCalled()
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({ error: 'A comment is required.', submitting: false })
  })

  it.each(rejectedActions)('keeps the %s dialog and entered comment after %s rejects', async (action, method, message, code, expectedRequest) => {
    const stateRef = { current: initial() }
    const api = { ...successApi(), [method]: vi.fn(async () => { throw Object.assign(new Error(message), { code }) }) }
    const controller = controllerFor(stateRef, api)

    await controller.openActionDialog({ id: `${action}-trigger` }, 'proposal:one', action)
    controller.updateComment('  Evidence remains valid after recheck.  ')
    await controller.confirmAction()

    expect(api[method]).toHaveBeenCalledTimes(1)
    if (action === 'feedback') expect(api.artifactFeedback).toHaveBeenCalledWith(expectedRequest)
    else expect(api[method]).toHaveBeenCalledWith('proposal:one', expectedRequest)
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({
      id: 'review-action', action, requestId: 'request-1', comment: '  Evidence remains valid after recheck.  ', error: message, submitting: false,
    })
    expect(api.artifacts).not.toHaveBeenCalled()
    expect(api.reviewCenter).not.toHaveBeenCalled()
    expect(api.feedback).not.toHaveBeenCalled()
    expect(api.journey).not.toHaveBeenCalled()
    expect(api.summary).not.toHaveBeenCalled()
  })

  it('does not close a Review Center dialog while its action is submitting', () => {
    const stateRef = { current: { ...initial(), modalStack: [{ id: 'review-action', submitting: true, triggerId: 'approve-trigger' }] } }
    const controller = controllerFor(stateRef, successApi())

    controller.closeDialog()

    expect(stateRef.current.modalStack).toHaveLength(1)
  })

  it('ignores an action completion after another modal replaces the submitting dialog', async () => {
    const stateRef = { current: initial() }
    const pending = deferred()
    const api = { ...successApi(), reviewArtifact: vi.fn(() => pending.promise) }
    const controller = controllerFor(stateRef, api)

    await controller.openActionDialog({ id: 'approve-trigger' }, 'proposal:one', 'approve')
    controller.updateComment('Checked against source evidence.')
    const confirmation = controller.confirmAction()
    stateRef.current = { ...stateRef.current, modalStack: [{ id: 'other-modal' }] }
    pending.resolve({ event: { event_id: 'decision-1' } })
    await confirmation

    expect(stateRef.current.modalStack).toEqual([{ id: 'other-modal' }])
    expect(api.artifacts).not.toHaveBeenCalled()
  })
})
