import { describe, expect, it, vi } from 'vitest'
import { createReviewCenterController } from '../static/reviewCenterController.js'
import { pinQueueArtifact } from '../static/reviewCenterInlineState.js'

const artifact = { artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'needs-review', title: 'Proposal one', review: { status: 'needs-review' } }
const initial = () => ({
  artifacts: [artifact], feedback: [], journey: [], summary: {}, reviewCenter: { queue: [artifact], feedback: [], decisions: [] },
  modalStack: [], reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' }, inlineByKey: {} },
})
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

const availableActions = Object.freeze({
  draft: ['request-changes', 'reject'],
  'needs-review': ['approve', 'request-changes', 'reject'],
  'changes-requested': ['approve', 'retract-change-request', 'reject'],
})
const projectedArtifact = status => ({
  ...artifact, status,
  review: {
    status, projected_status: status, expected_version: 3, current: true,
    available_actions: availableActions[status],
    ...(status === 'draft' ? { promotion_eligibility: {
      eligible: true, artifact_id: artifact.artifact_id, digest: artifact.digest, version: 3, status,
    } } : {}),
  },
})
const bindingKey = (surface, status) => Object.freeze({
  surface, artifactId: artifact.artifact_id, digest: artifact.digest, status, version: 3,
})
const inlineState = (surface, status, rationale = '  Bounded rationale.  ') => {
  const snapshot = projectedArtifact(status)
  const row = {
    ...snapshot, artifact_digest: snapshot.digest, projected_status: status,
    expected_version: snapshot.version, current: true, available_actions: availableActions[status],
    promotion_eligibility: snapshot.review.promotion_eligibility,
  }
  const inlineReview = { rationale, preview: { phase: 'ready', value: snapshot } }
  const base = { ...initial(), artifacts: [snapshot], reviewCenter: { ...initial().reviewCenter, queue: [row] } }
  return surface === 'inventory'
    ? { ...base, modalStack: [{ id: 'artifact', artifact: snapshot, tab: 'content', inlineReview }] }
    : { ...base, reviewCenterView: { ...base.reviewCenterView, inlineByKey: {
        [`${snapshot.artifact_id}\u0000${snapshot.digest}`]: inlineReview,
      } } }
}
const queueRow = (snapshot, visibleStatus) => ({
  ...snapshot, artifact_digest: snapshot.digest, projected_status: snapshot.review.status,
  expected_version: snapshot.version, current: true, visible_status: visibleStatus,
  available_actions: snapshot.review.available_actions,
})
const twoRowQueueFixture = () => {
  const second = {
    artifact_id: 'proposal:two', digest: 'sha256:two', version: 3, status: 'needs-review', title: 'Proposal two',
    review: { status: 'needs-review', projected_status: 'needs-review', expected_version: 3, current: true, available_actions: ['approve', 'request-changes', 'reject'] },
  }
  const first = projectedArtifact('needs-review')
  const firstResult = { ...first, status: 'needs-process', review: { status: 'needs-process', projected_status: 'needs-process', expected_version: 3, current: true, available_actions: [] } }
  const secondResult = { ...second, status: 'changes-requested', review: { status: 'changes-requested', projected_status: 'changes-requested', expected_version: 3, current: true, available_actions: ['approve'] } }
  const base = inlineState('queue', 'needs-review')
  const secondKey = `${second.artifact_id}\u0000${second.digest}`
  const stateRef = { current: {
    ...base, artifacts: [first, second], reviewCenter: { ...base.reviewCenter, queue: [queueRow(first, 'Needs review'), queueRow(second, 'Needs review')] },
    reviewCenterView: {
      ...base.reviewCenterView, filters: { status: 'Needs review', kind: 'all', current: 'all' },
      inlineByKey: { ...base.reviewCenterView.inlineByKey, [secondKey]: { rationale: 'Recover this row with the bounded evidence.', preview: { phase: 'ready', value: second } } },
    },
  } }
  const api = {
    ...successApi(), preview: vi.fn().mockResolvedValueOnce(firstResult).mockResolvedValueOnce(secondResult),
    reviewArtifact: vi.fn().mockResolvedValueOnce({ event: { event_id: 'decision-1' } }).mockRejectedValueOnce(Object.assign(new Error('Artifact status is stale.'), { code: 'REVIEW_STALE' })),
    artifacts: vi.fn().mockResolvedValueOnce({ artifacts: [firstResult, second] }).mockResolvedValueOnce({ artifacts: [firstResult, secondResult] }),
    reviewCenter: vi.fn()
      .mockResolvedValueOnce({ queue: [queueRow(firstResult, 'Needs process'), queueRow(second, 'Needs review')], feedback: [], decisions: [], counts: {}, attention_count: 0 })
      .mockResolvedValueOnce({ queue: [queueRow(firstResult, 'Needs process'), queueRow(secondResult, 'Changes requested')], feedback: [], decisions: [], counts: {}, attention_count: 1 }),
  }
  return { stateRef, api, secondBinding: Object.freeze({ surface: 'queue', artifactId: second.artifact_id, digest: second.digest, status: 'needs-review', version: 3 }) }
}
const inlineRequestCases = Object.freeze([
  ['draft', 'promote', 'promoteArtifact'],
  ['draft', 'request-changes', 'reviewArtifact'],
  ['draft', 'reject', 'reviewArtifact'],
  ['needs-review', 'approve', 'reviewArtifact'],
  ['needs-review', 'request-changes', 'reviewArtifact'],
  ['needs-review', 'reject', 'reviewArtifact'],
  ['changes-requested', 'approve', 'reviewArtifact'],
  ['changes-requested', 'retract-change-request', 'reviewArtifact'],
  ['changes-requested', 'reject', 'reviewArtifact'],
].flatMap(testCase => ['inventory', 'queue'].map(surface => [surface, ...testCase])))

describe('direct inline submission attempts', () => {
  it.each(inlineRequestCases)(
    'submits %s %s %s with one exact immutable request',
    async (surface, status, action, client) => {
      const stateRef = { current: inlineState(surface, status) }
      const api = successApi()
      const controller = controllerFor(stateRef, api)

      await controller.submitInlineAction({
        surface, artifactId: artifact.artifact_id, action, bindingKey: bindingKey(surface, status),
      })

      const expected = {
        ...(action === 'promote' ? {} : { action }), actor: 'local-operator', comment: 'Bounded rationale.',
        expected_digest: artifact.digest,
        ...(action === 'promote' ? {} : { expected_status: status }),
        expected_version: 3, request_id: 'request-1',
      }
      expect(api[client]).toHaveBeenCalledWith(artifact.artifact_id, expected)
      expect(api.promoteArtifact).toHaveBeenCalledTimes(client === 'promoteArtifact' ? 1 : 0)
      expect(api.reviewArtifact).toHaveBeenCalledTimes(client === 'reviewArtifact' ? 1 : 0)
      expect(api.artifacts).toHaveBeenCalledTimes(1)
      expect(api.reviewCenter).toHaveBeenCalledTimes(1)
      expect(api.feedback).toHaveBeenCalledTimes(1)
      expect(api.journey).toHaveBeenCalledTimes(1)
      expect(api.summary).toHaveBeenCalledTimes(1)
      expect(stateRef.current.modalStack).not.toContainEqual(expect.objectContaining({ id: 'review-action' }))
    },
  )

  it.each(['inventory', 'queue'])('locks duplicate %s clicks behind the visible frozen attempt', async surface => {
    const pending = deferred()
    const stateRef = { current: inlineState(surface, 'needs-review') }
    const api = { ...successApi(), reviewArtifact: vi.fn(() => pending.promise) }
    const controller = controllerFor(stateRef, api)
    const input = {
      surface, artifactId: artifact.artifact_id, action: 'approve', bindingKey: bindingKey(surface, 'needs-review'),
    }

    const first = controller.submitInlineAction(input)
    const active = surface === 'inventory'
      ? stateRef.current.modalStack.at(-1).inlineReview
      : stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(active).toMatchObject({
      rationale: '  Bounded rationale.  ',
      attempt: {
        action: 'approve', requestId: 'request-1',
        binding: { artifactId: 'proposal:one', digest: 'sha256:one', status: 'needs-review', version: 3 },
      },
      message: { text: 'Submitting durable review action…', retryable: false },
    })
    expect(Object.isFrozen(active.attempt)).toBe(true)
    expect(Object.isFrozen(active.attempt.binding)).toBe(true)
    expect(Object.isFrozen(active.attempt.payload)).toBe(true)

    await controller.submitInlineAction({ ...input, action: 'reject' })
    expect(api.reviewArtifact).toHaveBeenCalledTimes(1)
    expect(api.preview).not.toHaveBeenCalled()
    pending.resolve({ event: { event_id: 'decision-1' } })
    await first
  })

  it.each(['inventory', 'queue'])('keeps the frozen %s rationale visible while an attempt can be retried', async surface => {
    const pending = deferred()
    const stateRef = { current: inlineState(surface, 'needs-review', 'Frozen retry rationale.') }
    const api = { ...successApi(), reviewArtifact: vi.fn(() => pending.promise) }
    const controller = controllerFor(stateRef, api)
    const input = {
      surface, artifactId: artifact.artifact_id, action: 'approve', bindingKey: bindingKey(surface, 'needs-review'),
    }

    const submission = controller.submitInlineAction(input)
    controller.updateInlineRationale(surface, artifact.artifact_id, artifact.digest, 'Drifted visible rationale.')

    const active = surface === 'inventory'
      ? stateRef.current.modalStack.at(-1).inlineReview
      : stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(active.rationale).toBe('Frozen retry rationale.')
    expect(active.attempt.payload.comment).toBe('Frozen retry rationale.')
    pending.resolve({ event: { event_id: 'decision-1' } })
    await submission
  })

  it.each(['inventory', 'queue'])('rejects whitespace-only %s rationale before request creation', async surface => {
    const stateRef = { current: inlineState(surface, 'needs-review', '   ') }
    const api = successApi()
    const randomUUID = vi.fn(() => 'request-1')
    const controller = createReviewCenterController({
      api, getState: () => stateRef.current, setState: next => { stateRef.current = next }, draw: vi.fn(),
      document: { getElementById: vi.fn(() => null) }, randomUUID,
    })

    await controller.submitInlineAction({
      surface, artifactId: artifact.artifact_id, action: 'approve', bindingKey: bindingKey(surface, 'needs-review'),
    })

    expect(randomUUID).not.toHaveBeenCalled()
    expect(api.reviewArtifact).not.toHaveBeenCalled()
  })

  it.each(['inventory', 'queue'].flatMap(surface => [
    [surface, 'digest', 'sha256:stale'],
    [surface, 'status', 'changes-requested'],
    [surface, 'version', 4],
  ]))('rejects a %s action with a stale %s binding before request creation', async (surface, field, value) => {
    const stateRef = { current: inlineState(surface, 'needs-review') }
    const api = successApi()
    const randomUUID = vi.fn(() => 'request-1')
    const controller = createReviewCenterController({
      api, getState: () => stateRef.current, setState: next => { stateRef.current = next }, draw: vi.fn(),
      document: { getElementById: vi.fn(() => null) }, randomUUID,
    })

    await controller.submitInlineAction({
      surface, artifactId: artifact.artifact_id, action: 'approve',
      bindingKey: Object.freeze({ ...bindingKey(surface, 'needs-review'), [field]: value }),
    })

    expect(randomUUID).not.toHaveBeenCalled()
    expect(api.reviewArtifact).not.toHaveBeenCalled()
  })

  it('does not expose the removed confirmation-dialog controller surface', () => {
    const stateRef = { current: initial() }
    const controller = controllerFor(stateRef, successApi())

    expect(controller).not.toHaveProperty('openActionDialog')
    expect(controller).not.toHaveProperty('confirmAction')
    expect(controller).not.toHaveProperty('refreshStale')
  })
})

describe('Review Center preview and recovery controller', () => {
  it.each([
    ['inventory', 'needs-review', 'approve', 'REVIEW_REQUEST_CONFLICT', 'reviewArtifact'],
    ['queue', 'needs-review', 'approve', 'REVIEW_REQUEST_CONFLICT', 'reviewArtifact'],
    ['inventory', 'needs-review', 'approve', 'REVIEW_STALE', 'reviewArtifact'],
    ['queue', 'needs-review', 'approve', 'REVIEW_STALE', 'reviewArtifact'],
    ['inventory', 'draft', 'promote', 'REVIEW_PROMOTION_CONFLICT', 'promoteArtifact'],
    ['queue', 'draft', 'promote', 'REVIEW_PROMOTION_CONFLICT', 'promoteArtifact'],
    ['inventory', 'draft', 'promote', 'PROMOTION_STALE', 'promoteArtifact'],
    ['queue', 'draft', 'promote', 'PROMOTION_STALE', 'promoteArtifact'],
  ])('recovers %s %s %s from %s without exposing same-ID retry', async (surface, status, action, code, client) => {
    const rationale = `Recover ${code}.`
    const snapshot = projectedArtifact(status)
    const row = {
      ...snapshot, artifact_digest: snapshot.digest, projected_status: status,
      expected_version: snapshot.version, current: true, available_actions: availableActions[status],
      promotion_eligibility: snapshot.review.promotion_eligibility,
    }
    const stateRef = { current: inlineState(surface, status, rationale) }
    const api = {
      ...successApi(),
      preview: vi.fn(async () => snapshot),
      artifacts: vi.fn(async () => ({ artifacts: [snapshot] })),
      reviewCenter: vi.fn(async () => ({ queue: [row], feedback: [], decisions: [], counts: {}, attention_count: 1 })),
      [client]: vi.fn(async () => { throw Object.assign(new Error(`${code} recovery`), { code }) }),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface, artifactId: artifact.artifact_id, action, bindingKey: bindingKey(surface, status),
    })

    const recovered = surface === 'inventory'
      ? stateRef.current.modalStack.at(-1).inlineReview
      : stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(recovered).toMatchObject({
      rationale,
      preview: { phase: 'ready', value: snapshot },
      attempt: undefined,
      message: { text: `${code} recovery`, retryable: false },
    })
    expect(api.preview).toHaveBeenCalledWith(artifact.artifact_id)
    expect(api.artifacts).toHaveBeenCalledTimes(1)
    expect(api.reviewCenter).toHaveBeenCalledTimes(1)
    expect(api.feedback).toHaveBeenCalledTimes(1)
    expect(api.journey).toHaveBeenCalledTimes(1)
    expect(api.summary).toHaveBeenCalledTimes(1)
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
      bindingKey: bindingKey('inventory', 'draft'),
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

  it.each(['inventory', 'queue'])('retries an unknown %s outcome with the identical frozen payload and request ID', async surface => {
    const stateRef = { current: inlineState(surface, 'needs-review', 'Retry this exact payload.') }
    const api = {
      ...successApi(),
      reviewArtifact: vi.fn()
        .mockRejectedValueOnce(new Error('Connection closed after upload.'))
        .mockResolvedValueOnce({ event: { event_id: 'decision-1' } }),
    }
    const controller = controllerFor(stateRef, api)
    const identity = bindingKey(surface, 'needs-review')

    await controller.submitInlineAction({
      surface, artifactId: 'proposal:one', action: 'approve', bindingKey: identity,
    })
    const failed = surface === 'inventory'
      ? stateRef.current.modalStack.at(-1).inlineReview
      : stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(failed).toMatchObject({
      rationale: 'Retry this exact payload.',
      attempt: { action: 'approve', requestId: 'request-1' },
      message: { text: 'Connection closed after upload.', retryable: true },
    })
    const firstPayload = api.reviewArtifact.mock.calls[0][1]

    await controller.retryInlineAction({ bindingKey: identity })

    expect(api.reviewArtifact).toHaveBeenCalledTimes(2)
    expect(api.reviewArtifact.mock.calls[1][1]).toBe(firstPayload)
    expect(api.reviewArtifact.mock.calls[1][1].request_id).toBe('request-1')
  })

  it.each([
    ['unchanged', artifact, 'Keep this rationale.'],
    ['changed digest', { ...artifact, digest: 'sha256:two' }, ''],
    ['changed status', { ...artifact, status: 'changes-requested', review: { status: 'changes-requested' } }, ''],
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
      bindingKey: bindingKey('queue', 'needs-review'),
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

  it('mints a fresh request ID only after an authoritative conflict refresh and new click', async () => {
    const stateRef = { current: readyQueueState('Keep this rationale.') }
    const row = {
      ...artifact, artifact_digest: artifact.digest, projected_status: artifact.review.status,
      expected_version: artifact.version, current: true, available_actions: ['approve', 'request-changes', 'reject'],
    }
    const api = {
      ...successApi(), preview: vi.fn(async () => artifact),
      reviewArtifact: vi.fn()
        .mockRejectedValueOnce(Object.assign(new Error('Request binding is stale.'), { code: 'REVIEW_REQUEST_CONFLICT' }))
        .mockResolvedValueOnce({ event: { event_id: 'decision-2' } }),
      reviewCenter: vi.fn(async () => ({ queue: [row], feedback: [], decisions: [], counts: {}, attention_count: 1 })),
    }
    const randomUUID = vi.fn().mockReturnValueOnce('request-1').mockReturnValueOnce('request-2')
    const controller = createReviewCenterController({
      api, getState: () => stateRef.current, setState: next => { stateRef.current = next }, draw: vi.fn(),
      document: { getElementById: vi.fn(() => null) }, randomUUID,
    })
    const input = {
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      bindingKey: bindingKey('queue', 'needs-review'),
    }

    await controller.submitInlineAction(input)
    expect(randomUUID).toHaveBeenCalledTimes(1)
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      rationale: 'Keep this rationale.', attempt: undefined,
    })

    await controller.submitInlineAction(input)

    expect(api.reviewArtifact.mock.calls.map(([, payload]) => payload.request_id)).toEqual(['request-1', 'request-2'])
    expect(randomUUID).toHaveBeenCalledTimes(2)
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
      bindingKey: bindingKey('inventory', 'needs-review'),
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
      bindingKey: bindingKey('queue', 'draft'),
    })

    expect(api.preview).toHaveBeenCalledWith('proposal:one')
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      rationale: 'Promote this exact draft.', attempt: undefined,
      message: { text: 'Draft changed during promotion.', retryable: false },
    })
  })

  it.each([
    ['inventory', 'not found', Object.assign(new Error('Artifact not found.'), { status: 404 })],
    ['queue', 'not found', Object.assign(new Error('Artifact not found.'), { status: 404 })],
    ['inventory', 'validation', Object.assign(new Error('Comment was rejected.'), { status: 422 })],
    ['queue', 'validation', Object.assign(new Error('Comment was rejected.'), { status: 422 })],
  ])('shows a terminal inline %s %s error without same-ID retry', async (surface, _name, rejection) => {
    const stateRef = { current: inlineState(surface, 'needs-review', 'Validate this payload.') }
    const api = { ...successApi(), reviewArtifact: vi.fn(async () => { throw rejection }) }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface, artifactId: 'proposal:one', action: 'approve',
      bindingKey: bindingKey(surface, 'needs-review'),
    })

    const failed = surface === 'inventory'
      ? stateRef.current.modalStack.at(-1).inlineReview
      : stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']
    expect(failed).toMatchObject({
      rationale: 'Validate this payload.', preview: { phase: 'ready' },
      attempt: undefined, message: { text: rejection.message, retryable: false },
    })
    expect(api.preview).not.toHaveBeenCalled()
  })
  it('clears keyed rationale and exposes a retryable stale preview on digest mismatch', async () => {
    const pendingPreview = deferred()
    const stateRef = { current: initial() }
    const api = { ...successApi(), preview: vi.fn(() => pendingPreview.promise) }
    const controller = controllerFor(stateRef, api)

    controller.updateInlineRationale('queue', 'proposal:one', 'sha256:one', 'Keep this exact evidence.')
    const loading = controller.toggleQueueContent('proposal:one', 'sha256:one')
    pendingPreview.resolve({ ...artifact, digest: 'sha256:two' })
    await loading

    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toEqual({
      preview: { phase: 'error', value: null, error: 'Preview changed; retry against the latest digest.', request: 1, stale: true },
    })
  })

  it('clears only the acted-on row rationale after a durable action', async () => {
    const stateRef = { current: readyQueueState('Approve this row.') }
    const controller = controllerFor(stateRef, successApi())
    const key = 'proposal:one\u0000sha256:one'
    const otherKey = 'proposal:two\u0000sha256:two'

    controller.updateInlineRationale('queue', 'proposal:two', 'sha256:two', 'Do not clear this row.')
    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      bindingKey: bindingKey('queue', 'needs-review'),
    })

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toMatchObject({
      rationale: '', attempt: undefined,
      message: { text: 'Resulting status: Needs process', retryable: false },
    })
    expect(stateRef.current.reviewCenterView.inlineByKey[otherKey].rationale).toBe('Do not clear this row.')
  })

  it('keeps a successful Queue row visible when its resulting status leaves the active filter', async () => {
    const resulting = {
      ...projectedArtifact('needs-review'), status: 'needs-process',
      review: { status: 'needs-process', projected_status: 'needs-process', expected_version: 3, current: true, available_actions: [] },
    }
    const resultingRow = {
      ...resulting, artifact_digest: resulting.digest, projected_status: 'needs-process',
      expected_version: 3, current: true, visible_status: 'Needs process', available_actions: [],
    }
    const stateRef = { current: {
      ...inlineState('queue', 'needs-review'),
      reviewCenterView: {
        ...inlineState('queue', 'needs-review').reviewCenterView,
        filters: { status: 'Needs review', kind: 'all', current: 'all' },
      },
    } }
    const api = {
      ...successApi(), preview: vi.fn(async () => resulting),
      artifacts: vi.fn(async () => ({ artifacts: [resulting] })),
      reviewCenter: vi.fn(async () => ({ queue: [resultingRow], feedback: [], decisions: [], counts: {}, attention_count: 0 })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      bindingKey: bindingKey('queue', 'needs-review'),
    })

    expect(stateRef.current.reviewCenterView.transientVisibleArtifactIds).toEqual(['proposal:one'])
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      preview: { phase: 'ready', value: resulting }, rationale: '', attempt: undefined,
      message: { text: 'Resulting status: Needs process', retryable: false },
    })
  })

  it('keeps an authoritatively rebound Queue row visible when recovery leaves the active filter', async () => {
    const refreshed = {
      ...artifact, status: 'changes-requested',
      review: { status: 'changes-requested', projected_status: 'changes-requested', expected_version: 3, current: true, available_actions: ['approve'] },
    }
    const row = {
      ...refreshed, artifact_digest: refreshed.digest, projected_status: 'changes-requested',
      expected_version: 3, current: true, visible_status: 'Changes requested', available_actions: ['approve'],
    }
    const stateRef = { current: {
      ...readyQueueState('Keep only if rebound unchanged.'),
      reviewCenterView: {
        ...readyQueueState().reviewCenterView,
        filters: { status: 'Needs review', kind: 'all', current: 'all' },
      },
    } }
    const api = {
      ...successApi(), preview: vi.fn(async () => refreshed),
      reviewArtifact: vi.fn(async () => { throw Object.assign(new Error('Artifact status is stale.'), { code: 'REVIEW_STALE' }) }),
      artifacts: vi.fn(async () => ({ artifacts: [refreshed] })),
      reviewCenter: vi.fn(async () => ({ queue: [row], feedback: [], decisions: [], counts: {}, attention_count: 1 })),
    }
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      bindingKey: bindingKey('queue', 'needs-review'),
    })

    expect(stateRef.current.reviewCenterView.transientVisibleArtifactIds).toEqual(['proposal:one'])
    expect(stateRef.current.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toMatchObject({
      rationale: '', attempt: undefined,
      message: { text: 'Artifact status is stale.', retryable: false },
    })
  })

  it('keeps completed and recovered Queue rows visible together under a retained filter', async () => {
    const { stateRef, api, secondBinding } = twoRowQueueFixture()
    const controller = controllerFor(stateRef, api)

    await controller.submitInlineAction({
      surface: 'queue', artifactId: artifact.artifact_id, action: 'approve', bindingKey: bindingKey('queue', 'needs-review'),
    })
    await controller.submitInlineAction({
      surface: 'queue', artifactId: 'proposal:two', action: 'approve', bindingKey: secondBinding,
    })

    expect(stateRef.current.reviewCenterView.transientVisibleArtifactIds).toEqual(['proposal:one', 'proposal:two'])
    const repinned = pinQueueArtifact(stateRef.current, 'proposal:two')
    expect(repinned.reviewCenterView.transientVisibleArtifactIds).toEqual(['proposal:one', 'proposal:two'])
    expect(repinned.reviewCenterView.transientVisibleArtifactIds).not.toBe(stateRef.current.reviewCenterView.transientVisibleArtifactIds)
  })

  it('releases transient Queue visibility when the operator changes a filter', () => {
    const base = readyQueueState()
    const stateRef = { current: {
      ...base,
      reviewCenterView: { ...base.reviewCenterView, transientVisibleArtifactIds: ['proposal:one'] },
    } }
    const controller = controllerFor(stateRef, successApi())

    controller.updateFilters({ status: 'Rejected' })

    expect(stateRef.current.reviewCenterView.filters.status).toBe('Rejected')
    expect(stateRef.current.reviewCenterView.transientVisibleArtifactIds).toEqual([])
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

    controller.updateInlineRationale('queue', 'proposal:one', 'sha256:one', 'Keep the rationale visible.')
    await controller.toggleQueueContent('proposal:one', 'sha256:one')
    await controller.toggleQueueContent('proposal:one', 'sha256:one')

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toEqual({ rationale: 'Keep the rationale visible.' })
  })

  it.each([
    ['pending', { attempt: { requestId: 'request-1' }, message: { text: 'Submitting durable review action…', retryable: false } }],
    ['retryable', { attempt: { requestId: 'request-1' }, message: { text: 'Outcome unknown.', retryable: true } }],
  ])('cannot collapse exact Queue content while an attempt is %s', async (_name, attemptState) => {
    const key = 'proposal:one\u0000sha256:one'
    const base = readyQueueState('Keep exact evidence visible.')
    const stateRef = { current: {
      ...base,
      reviewCenterView: { ...base.reviewCenterView, inlineByKey: {
        ...base.reviewCenterView.inlineByKey,
        [key]: { ...base.reviewCenterView.inlineByKey[key], ...attemptState },
      } },
    } }
    const before = stateRef.current.reviewCenterView.inlineByKey[key]
    const controller = controllerFor(stateRef, successApi())

    await controller.toggleQueueContent('proposal:one', 'sha256:one')

    expect(stateRef.current.reviewCenterView.inlineByKey[key]).toEqual(before)
  })

})
