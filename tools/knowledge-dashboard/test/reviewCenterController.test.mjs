import { describe, expect, it, vi } from 'vitest'
import { createReviewCenterController } from '../static/reviewCenterController.js'

const artifact = { artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'needs-review', title: 'Proposal one', review: { status: 'needs-review' } }
const initial = () => ({
  artifacts: [artifact], feedback: [], journey: [], summary: {}, reviewCenter: { queue: [artifact], feedback: [], decisions: [] },
  modalStack: [], reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' }, inlineByKey: {} },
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

const readyQueueState = (rationale = '  Checked against source evidence.  ') => {
  const row = {
    ...artifact, artifact_digest: artifact.digest, projected_status: 'needs-review', expected_version: 3,
    current: true, available_actions: ['approve', 'request-changes', 'reject'],
  }
  const key = `${artifact.artifact_id}\u0000${artifact.digest}`
  return {
    ...initial(),
    reviewCenter: { ...initial().reviewCenter, queue: [row] },
    reviewCenterView: { ...initial().reviewCenterView, inlineByKey: {
      [key]: { rationale, preview: { phase: 'ready', value: artifact } },
    } },
  }
}

describe('Review Center action dialog controller', () => {
  it('submits a ready Queue action directly with no confirmation modal', async () => {
    const stateRef = { current: readyQueueState() }
    const api = successApi()
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })

    expect(api.reviewArtifact).toHaveBeenCalledWith('proposal:one', {
      action: 'approve', actor: 'local-operator', comment: 'Checked against source evidence.',
      expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3, request_id: 'request-1',
    })
    expect(stateRef.current.modalStack).toEqual([])
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toBeUndefined()
  })

  it('submits the ready Inventory artifact through the same direct path', async () => {
    const inventoryArtifact = {
      ...artifact,
      review: {
        status: 'needs-review', projected_status: 'needs-review', expected_version: 3, current: true,
        available_actions: ['approve', 'request-changes', 'reject'],
      },
    }
    const stateRef = { current: {
      ...initial(), artifacts: [inventoryArtifact],
      modalStack: [{
        id: 'artifact', artifact: inventoryArtifact, tab: 'content',
        inlineReview: { preview: { phase: 'ready', value: inventoryArtifact }, rationale: 'Approve this Inventory evidence.' },
      }],
    } }
    const api = successApi()
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'inventory', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })

    expect(api.reviewArtifact).toHaveBeenCalledWith('proposal:one', expect.objectContaining({
      action: 'approve', comment: 'Approve this Inventory evidence.', request_id: 'request-1',
    }))
    expect(stateRef.current.modalStack).toEqual([expect.objectContaining({
      id: 'artifact', inlineReview: expect.objectContaining({ rationale: '', attempt: undefined }),
    })])
    expect(stateRef.current.modalStack).not.toContainEqual(expect.objectContaining({ id: 'review-action' }))
  })

  it('rebinds and unlocks Inventory after Promote changes to resulting_digest', async () => {
    const draft = {
      ...artifact, status: 'draft',
      review: {
        status: 'draft', projected_status: 'draft', expected_version: 3, current: true,
        available_actions: ['request-changes', 'reject'],
        promotion_eligibility: { eligible: true, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'draft' },
      },
    }
    const published = {
      ...draft, digest: 'sha256:published', status: 'published', content: 'Published exact content',
      review: { status: 'published', projected_status: 'published', expected_version: 4, current: true, available_actions: [] },
      version: 4,
    }
    const stateRef = { current: {
      ...initial(), artifacts: [draft], modalStack: [{
        id: 'artifact', artifact: draft, tab: 'content',
        inlineReview: { preview: { phase: 'ready', value: draft }, rationale: 'Promote this exact draft.' },
      }],
    } }
    const api = {
      ...successApi(),
      promoteArtifact: vi.fn(async () => ({
        event: { event_id: 'promotion-1' }, reviewed_digest: 'sha256:one', resulting_digest: 'sha256:published', status: 'published',
      })),
      preview: vi.fn(async () => published),
      artifacts: vi.fn(async () => ({ artifacts: [published] })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'inventory', artifactId: 'proposal:one', action: 'promote',
      digest: 'sha256:one', status: 'draft', version: 3,
    })

    expect(api.preview).toHaveBeenCalledWith('proposal:one')
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({
      artifact: { digest: 'sha256:published', status: 'published' },
      inlineReview: {
        preview: { phase: 'ready', value: { digest: 'sha256:published', content: 'Published exact content' } },
        rationale: '', attempt: undefined,
      },
    })
  })

  it('retries an unknown mutation outcome with the identical frozen payload and request ID', async () => {
    const stateRef = { current: readyQueueState('Retry this exact payload.') }
    const api = {
      ...successApi(),
      reviewArtifact: vi.fn()
        .mockRejectedValueOnce(new Error('Connection closed after upload.'))
        .mockResolvedValueOnce({ event: { event_id: 'decision-1' } }),
    }
    const controller = controllerFor(stateRef, api)
    const identity = { surface: 'queue', artifactId: 'proposal:one', digest: 'sha256:one' }

    await controller.submitInlineAction({
      ...identity, action: 'approve', status: 'needs-review', version: 3,
    })
    const failed = stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(failed).toMatchObject({
      rationale: 'Retry this exact payload.',
      attempt: { action: 'approve', requestId: 'request-1' },
      message: { text: 'Connection closed after upload.', retryable: true },
    })
    const firstPayload = api.reviewArtifact.mock.calls[0][1]

    await controller.retryInlineAction(identity)

    expect(api.reviewArtifact).toHaveBeenCalledTimes(2)
    expect(api.reviewArtifact.mock.calls[1][1]).toBe(firstPayload)
    expect(api.reviewArtifact.mock.calls[1][1].request_id).toBe('request-1')
  })

  it.each([
    ['unchanged', artifact, 'Keep this rationale.'],
    ['changed version', { ...artifact, version: 4 }, ''],
  ])('refreshes a Queue request conflict against an %s exact binding', async (_name, refreshed, expectedRationale) => {
    const stateRef = { current: readyQueueState('Keep this rationale.') }
    const row = {
      ...refreshed, artifact_digest: refreshed.digest, projected_status: refreshed.review.status,
      expected_version: refreshed.version, current: true, available_actions: ['approve', 'request-changes', 'reject'],
    }
    const api = {
      ...successApi(),
      preview: vi.fn(async () => refreshed),
      reviewArtifact: vi.fn(async () => { throw Object.assign(new Error('Request binding is stale.'), { code: 'REVIEW_REQUEST_CONFLICT' }) }),
      artifacts: vi.fn(async () => ({ artifacts: [refreshed] })),
      reviewCenter: vi.fn(async () => ({ queue: [row], feedback: [], decisions: [], counts: {}, attention_count: 1 })),
    }
    const randomUUID = vi.fn(() => 'request-1')
    const controller = createReviewCenterController({
      api, getState: () => stateRef.current, setState: next => { stateRef.current = next }, draw: vi.fn(),
      activateModal: vi.fn(), deactivateModal: vi.fn(), document: { getElementById: vi.fn(() => null), querySelector: vi.fn(() => null) }, randomUUID,
    })

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })

    expect(api.preview).toHaveBeenCalledWith('proposal:one')
    expect(randomUUID).toHaveBeenCalledTimes(1)
    expect(stateRef.current.reviewCenterView.inlineByKey[`proposal:one\u0000${refreshed.digest}`]).toMatchObject({
      rationale: expectedRationale,
      preview: { phase: 'ready', value: refreshed },
      attempt: undefined,
      message: { text: 'Request binding is stale.', retryable: false },
    })
  })

  it('refreshes Inventory content and clears rationale when an authoritative binding changes', async () => {
    const original = {
      ...artifact,
      review: { status: 'needs-review', projected_status: 'needs-review', expected_version: 3, current: true, available_actions: ['approve'] },
    }
    const refreshed = {
      ...original, digest: 'sha256:two', version: 4,
      review: { ...original.review, expected_version: 4 },
    }
    const stateRef = { current: {
      ...initial(), artifacts: [original],
      modalStack: [{ id: 'artifact', artifact: original, tab: 'content', inlineReview: {
        preview: { phase: 'ready', value: original }, rationale: 'Do not cross bindings.',
      } }],
    } }
    const api = {
      ...successApi(), preview: vi.fn(async () => refreshed),
      reviewArtifact: vi.fn(async () => { throw Object.assign(new Error('Artifact status is stale.'), { code: 'REVIEW_STALE' }) }),
      artifacts: vi.fn(async () => ({ artifacts: [refreshed] })), reviewCenter: vi.fn(async () => ({ queue: [], feedback: [], decisions: [], counts: {}, attention_count: 0 })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'inventory', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })

    expect(stateRef.current.modalStack.at(-1)).toMatchObject({
      artifact: refreshed,
      inlineReview: { rationale: '', preview: { phase: 'ready', value: refreshed }, attempt: undefined },
    })
  })

  it('refreshes a promotion conflict without exposing same-ID retry', async () => {
    const draft = {
      ...artifact, status: 'draft', review: { status: 'draft' },
    }
    const row = {
      ...draft, artifact_digest: draft.digest, projected_status: 'draft', expected_version: 3, current: true,
      available_actions: ['request-changes', 'reject'],
      promotion_eligibility: { eligible: true, artifact_id: draft.artifact_id, digest: draft.digest, version: 3, status: 'draft' },
    }
    const stateRef = { current: {
      ...readyQueueState('Promote this exact draft.'), reviewCenter: { ...initial().reviewCenter, queue: [row] },
      reviewCenterView: { ...initial().reviewCenterView, inlineByKey: {
        'proposal:one\u0000sha256:one': { rationale: 'Promote this exact draft.', preview: { phase: 'ready', value: draft } },
      } },
    } }
    const api = {
      ...successApi(), preview: vi.fn(async () => draft),
      promoteArtifact: vi.fn(async () => { throw Object.assign(new Error('Draft changed during promotion.'), { code: 'REVIEW_PROMOTION_CONFLICT' }) }),
      artifacts: vi.fn(async () => ({ artifacts: [draft] })), reviewCenter: vi.fn(async () => ({ queue: [row], feedback: [], decisions: [], counts: {}, attention_count: 1 })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'promote',
      digest: 'sha256:one', status: 'draft', version: 3,
    })

    expect(api.preview).toHaveBeenCalledWith('proposal:one')
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      rationale: 'Promote this exact draft.', attempt: undefined,
      message: { text: 'Draft changed during promotion.', retryable: false },
    })
  })

  it.each([
    ['not found', Object.assign(new Error('Artifact not found.'), { status: 404 })],
    ['validation', Object.assign(new Error('Comment was rejected.'), { status: 422 })],
  ])('does not offer same-ID retry for an authoritative HTTP %s error', async (_name, rejection) => {
    const stateRef = { current: readyQueueState('Validate this payload.') }
    const api = { ...successApi(), reviewArtifact: vi.fn(async () => { throw rejection }) }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })

    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      attempt: undefined, message: { text: rejection.message, retryable: false },
    })
    expect(api.preview).not.toHaveBeenCalled()
  })
  it('prefills only the source-row comment and exposes a retryable stale preview on digest mismatch', async () => {
    const pendingPreview = deferred()
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockResolvedValueOnce(artifact).mockReturnValueOnce(pendingPreview.promise) }
    const controller = controllerFor(stateRef, api)

    controller.updateInlineRationale('proposal:one', 'sha256:one', 'Keep this exact evidence.')
    await controller.openActionDialog({ id: 'approve-one' }, 'proposal:one', 'approve', 'proposal:one\u0000sha256:one')
    expect(stateRef.current.modalStack.at(-1).comment).toBe('Keep this exact evidence.')

    const loading = controller.toggleQueueContent('proposal:one', 'sha256:one')
    pendingPreview.resolve({ ...artifact, digest: 'sha256:two' })
    await loading

    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toEqual({
      preview: { phase: 'error', value: null, error: 'Preview changed; retry against the latest digest.', request: 1, stale: true },
    })
  })

  it('preserves a row rationale after cancelling its action dialog', async () => {
    const stateRef = { current: initial() }
    const controller = controllerFor(stateRef, successApi())
    const key = 'proposal:one\u0000sha256:one'

    controller.updateInlineRationale('proposal:one', 'sha256:one', 'Keep this when I cancel.')
    await controller.openActionDialog({ id: 'approve-one' }, 'proposal:one', 'approve', key)
    controller.closeDialog()

    expect(stateRef.current.reviewCenterView.inlineByKey[key].rationale).toBe('Keep this when I cancel.')
  })

  it('clears only the acted-on row rationale after a durable action', async () => {
    const stateRef = { current: initial() }
    const controller = controllerFor(stateRef, successApi())
    const key = 'proposal:one\u0000sha256:one'
    const otherKey = 'proposal:two\u0000sha256:two'

    controller.updateInlineRationale('proposal:one', 'sha256:one', 'Approve this row.')
    controller.updateInlineRationale('proposal:two', 'sha256:two', 'Do not clear this row.')
    await controller.openActionDialog({ id: 'approve-one' }, 'proposal:one', 'approve', key)
    await controller.confirmAction()

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toBeUndefined()
    expect(stateRef.current.reviewCenterView.inlineByKey[otherKey].rationale).toBe('Do not clear this row.')
  })

  it('retries an errored row preview and ignores superseded completions', async () => {
    const first = deferred(), second = deferred()
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise) }
    const controller = controllerFor(stateRef, api)
    const key = 'proposal:one\u0000sha256:one'

    const initialLoad = controller.toggleQueueContent('proposal:one', 'sha256:one')
    const retry = controller.retryQueueContent('proposal:one', 'sha256:one')
    second.resolve({ ...artifact, content: 'new preview' })
    await retry
    first.resolve({ ...artifact, content: 'old preview' })
    await initialLoad

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toMatchObject({
      preview: { phase: 'ready', value: expect.objectContaining({ content: 'new preview' }) },
    })
  })

  it('marks a failed row preview retryable before retrying it', async () => {
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockRejectedValueOnce(new Error('Preview unavailable')).mockResolvedValueOnce({ ...artifact, content: 'recovered preview' }) }
    const controller = controllerFor(stateRef, api)
    const key = 'proposal:one\u0000sha256:one'

    await controller.toggleQueueContent('proposal:one', 'sha256:one')
    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toMatchObject({ preview: { phase: 'error', error: 'Preview unavailable' } })
    await controller.retryQueueContent('proposal:one', 'sha256:one')

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toMatchObject({ preview: { phase: 'ready', value: expect.objectContaining({ content: 'recovered preview' }) } })
  })

  it('collapses preview content while retaining the row rationale', async () => {
    const stateRef = { current: initial() }
    const controller = controllerFor(stateRef, successApi())
    const key = 'proposal:one\u0000sha256:one'

    controller.updateInlineRationale('proposal:one', 'sha256:one', 'Keep the rationale visible.')
    await controller.toggleQueueContent('proposal:one', 'sha256:one')
    await controller.toggleQueueContent('proposal:one', 'sha256:one')

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toEqual({ rationale: 'Keep the rationale visible.' })
  })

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

    expect(api.reviewArtifact).toHaveBeenCalledWith('proposal:one', {
      action: 'approve', actor: 'local-operator', comment: 'Reviewed against the latest evidence.',
      expected_digest: 'sha256:one', expected_status: 'needs-review', expected_version: 3, request_id: 'request-1',
    })
    expect(state.modalStack.at(-1)).toMatchObject({ id: 'review-action', comment: 'Reviewed against the latest evidence.', error: 'Artifact status is stale', stale: true, submitting: false })
  })

  it('refreshes a typed stale dialog to a new digest and request before another decision', async () => {
    const refreshed = { ...artifact, digest: 'sha256:two', version: 4 }
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockResolvedValueOnce(artifact).mockResolvedValueOnce(refreshed), reviewArtifact: vi.fn(async () => { throw Object.assign(new Error('Artifact digest is stale'), { code: 'REVIEW_STALE' }) }) }
    const controller = controllerFor(stateRef, api)
    await controller.openActionDialog({ id: 'approve-trigger' }, artifact.artifact_id, 'approve')
    controller.updateComment('Review this exact digest.')
    await controller.confirmAction()
    await controller.refreshStale()
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({ artifact: { digest: 'sha256:two', version: 4 }, stale: false, comment: '', requestId: 'request-1' })
    expect(api.preview).toHaveBeenCalledTimes(2)
  })

  it('ignores stale refresh completion after the dialog is closed or replaced', async () => {
    const pending = deferred()
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockResolvedValueOnce(artifact).mockReturnValueOnce(pending.promise) }
    const controller = controllerFor(stateRef, api)
    await controller.openActionDialog({ id: 'approve-trigger' }, artifact.artifact_id, 'approve')
    stateRef.current = { ...stateRef.current, modalStack: [{ ...stateRef.current.modalStack[0], stale: true }] }
    const refresh = controller.refreshStale()
    controller.closeDialog()
    pending.resolve({ ...artifact, digest: 'sha256:late' })
    await refresh
    expect(stateRef.current.modalStack).toEqual([])
  })

  it('keeps stale refresh failures owned by the dialog and recognizes promotion conflicts', async () => {
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockResolvedValueOnce(artifact).mockRejectedValueOnce(new Error('Refresh unavailable')), promoteArtifact: vi.fn(async () => { throw Object.assign(new Error('Draft changed during recovery'), { code: 'REVIEW_PROMOTION_CONFLICT' }) }) }
    const controller = controllerFor(stateRef, api)
    await controller.openActionDialog({ id: 'promote-trigger' }, artifact.artifact_id, 'promote')
    controller.updateComment('Promote this digest.')
    await controller.confirmAction()
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({ stale: true })
    await expect(controller.refreshStale()).resolves.toBeUndefined()
    expect(stateRef.current.modalStack.at(-1)).toMatchObject({ stale: true, error: 'Refresh unavailable' })
  })

  it('lets only the newest preview request open a dialog after navigation races', async () => {
    const first = deferred(), second = deferred()
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise) }
    const controller = controllerFor(stateRef, api)
    const oldOpen = controller.openActionDialog({ id: 'old-trigger' }, 'proposal:old', 'approve')
    const newOpen = controller.openActionDialog({ id: 'new-trigger' }, 'proposal:new', 'reject')
    second.resolve({ ...artifact, artifact_id: 'proposal:new' }); await newOpen
    first.resolve({ ...artifact, artifact_id: 'proposal:old' }); await oldOpen
    expect(stateRef.current.modalStack).toEqual([expect.objectContaining({ action: 'reject', artifact: expect.objectContaining({ artifact_id: 'proposal:new' }) })])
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
      expect(api.artifactFeedback).toHaveBeenCalledWith({
        request_id: 'request-1', artifact_id: 'proposal:one', artifact_digest: 'sha256:one',
        reviewer: 'local-operator', note: 'Checked against source evidence.',
      })
    } else if (action === 'promote') {
      expect(api.promoteArtifact).toHaveBeenCalledWith('proposal:one', {
        actor: 'local-operator', comment: 'Checked against source evidence.', expected_digest: 'sha256:one',
        expected_version: 3, request_id: 'request-1',
      })
    } else {
      expect(api[method]).toHaveBeenCalledWith('proposal:one', {
        action, actor: 'local-operator', comment: 'Checked against source evidence.', expected_digest: 'sha256:one',
        expected_status: 'needs-review', expected_version: 3, request_id: 'request-1',
      })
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
