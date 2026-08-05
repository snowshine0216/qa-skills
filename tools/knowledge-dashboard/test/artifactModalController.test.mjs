import { describe, expect, it, vi } from 'vitest'
import {
  applyArtifactFeedbackSuccess,
  buildArtifactFeedbackRequest,
  completeArtifactFeedback,
  createArtifactFeedbackSubmitter,
  createArtifactFeedbackSession,
  createArtifactModalController,
  failArtifactFeedback,
  markArtifactFeedbackAttempt,
  setArtifactFeedbackNote,
  validateArtifactFeedback,
} from '../static/artifactModalController.js'
import { artifacts as renderLegacyArtifacts } from '../static/renderEvidence.js'

const artifact = Object.freeze({ artifact_id: 'domain:fixture', digest: 'sha256:fixture', status: 'draft' })

const deferred = () => {
  let resolve
  const promise = new Promise(resolvePromise => { resolve = resolvePromise })
  return { promise, resolve }
}

describe('artifact feedback request lifecycle', () => {
  it('builds the exact append-only request contract', () => {
    const session = { requestId: 'request-1', note: 'Preserve the exact recovery invariant.', error: '', saved: null }
    const request = buildArtifactFeedbackRequest({ artifact, session, reviewer: 'local-operator' })

    expect(Object.keys(request).sort()).toEqual(['artifact_digest', 'artifact_id', 'note', 'request_id', 'reviewer'])
    expect(request).toEqual({
      request_id: 'request-1', artifact_id: 'domain:fixture', artifact_digest: 'sha256:fixture',
      reviewer: 'local-operator', note: 'Preserve the exact recovery invariant.',
    })
  })

  it('mints once per intent and preserves the UUID through validation retry and success', () => {
    const randomUUID = vi.fn().mockReturnValueOnce('request-1').mockReturnValueOnce('request-2')
    const initial = createArtifactFeedbackSession(randomUUID)
    const invalid = validateArtifactFeedback(initial)
    const edited = setArtifactFeedbackNote(invalid.session, 'Retry this exact request.')
    const failed = failArtifactFeedback(edited, new Error('temporary failure'))
    const succeeded = completeArtifactFeedback(failed, { event: { event_id: 'event-1' } })

    expect(randomUUID).toHaveBeenCalledTimes(1)
    expect([initial.requestId, invalid.session.requestId, edited.requestId, failed.requestId, succeeded.requestId]).toEqual(Array(5).fill('request-1'))
    expect(invalid).toMatchObject({ valid: false, session: { error: 'Feedback is required.' } })
    expect(failed).toMatchObject({ error: 'temporary failure', saved: null })
    expect(succeeded).toMatchObject({ error: '', saved: { event: { event_id: 'event-1' } } })

    expect(createArtifactFeedbackSession(randomUUID).requestId).toBe('request-2')
    expect(randomUUID).toHaveBeenCalledTimes(2)
  })

  it('keeps a pre-attempt UUID but mints after an attempted payload changes', () => {
    const randomUUID = vi.fn().mockReturnValueOnce('request-1').mockReturnValueOnce('request-2')
    const initial = createArtifactFeedbackSession(randomUUID)
    const firstEdit = setArtifactFeedbackNote(initial, 'First draft.', randomUUID)
    const secondEdit = setArtifactFeedbackNote(firstEdit, 'Ready to send.', randomUUID)
    const attempted = markArtifactFeedbackAttempt({ artifact, session: secondEdit, reviewer: 'local-operator' })
    const exactRetry = setArtifactFeedbackNote(attempted.session, 'Ready to send.', randomUUID)
    const changedRetry = setArtifactFeedbackNote(exactRetry, 'Corrected after failure.', randomUUID)

    expect([initial.requestId, firstEdit.requestId, secondEdit.requestId, exactRetry.requestId]).toEqual(Array(4).fill('request-1'))
    expect(attempted.session.attemptedPayload).toEqual(attempted.request)
    expect(changedRetry).toMatchObject({ requestId: 'request-2', note: 'Corrected after failure.', attemptedPayload: null })
    expect(randomUUID).toHaveBeenCalledTimes(2)
  })

  it('records success without mutating artifact status', () => {
    const session = setArtifactFeedbackNote(createArtifactFeedbackSession(() => 'request-1'), 'Keep status stable.')
    const state = {
      artifacts: [artifact], feedback: [], journey: [], message: '',
      modalStack: [{ id: 'artifact', artifact, feedbackSession: session }],
    }
    const saved = { event: { event_id: 'event-1', note: session.note } }
    const next = applyArtifactFeedbackSuccess({ state, saved, journey: [{ type: 'feedback.recorded' }] })

    expect(next).not.toBe(state)
    expect(next.artifacts).toBe(state.artifacts)
    expect(next.artifacts[0].status).toBe('draft')
    expect(next.modalStack.at(-1).artifact.status).toBe('draft')
    expect(next.modalStack.at(-1).feedbackSession.saved).toBe(saved)
    expect(next.message).toContain('draft status is unchanged')
    expect(state.feedback).toEqual([])
  })

  it('merges a completed request globally after its artifact modal closes', () => {
    const saved = { event: { event_id: 'event-closed', artifact_id: artifact.artifact_id } }
    const state = { artifacts: [artifact], feedback: [], journey: [], message: '', modalStack: [] }

    const next = applyArtifactFeedbackSuccess({
      state, saved, journey: [{ event_id: 'journey-closed' }],
      submittedArtifact: artifact, submittedRequestId: 'request-closed',
    })

    expect(next.modalStack).toEqual([])
    expect(next.feedback).toEqual([saved.event])
    expect(next.journey).toEqual([{ event_id: 'journey-closed' }])
    expect(next.message).toContain('draft status is unchanged')
  })

  it('does not patch a newly opened artifact when an older request completes', () => {
    const otherArtifact = { artifact_id: 'domain:other', digest: 'sha256:other', status: 'processed' }
    const otherSession = { requestId: 'request-other', note: 'Other note.', error: '', saved: null }
    const modal = { id: 'artifact', artifact: otherArtifact, feedbackSession: otherSession, tab: 'review' }
    const saved = { event: { event_id: 'event-old', artifact_id: artifact.artifact_id } }
    const state = { artifacts: [artifact, otherArtifact], feedback: [], journey: [], message: '', modalStack: [modal] }

    const next = applyArtifactFeedbackSuccess({
      state, saved, journey: [{ event_id: 'journey-old' }],
      submittedArtifact: artifact, submittedRequestId: 'request-old',
      feedbackSession: { requestId: 'request-old', note: 'Old note.', error: '', saved },
    })

    expect(next.modalStack.at(-1)).toEqual(modal)
    expect(next.feedback).toEqual([saved.event])
    expect(next.journey).toEqual([{ event_id: 'journey-old' }])
    expect(next.message).toContain('draft status is unchanged')
  })

  it('commits failure and retries one intent with the same exact request', async () => {
    const requests = []
    const sessions = []
    const api = {
      artifactFeedback: vi.fn(async request => {
        requests.push(request)
        if (requests.length === 1) throw new Error('temporary feedback outage')
        return { event: { event_id: 'event-1', note: request.note } }
      }),
      journey: vi.fn(async () => ({ events: [{ type: 'feedback.recorded' }] })),
    }
    const submit = createArtifactFeedbackSubmitter({ api, reviewer: 'local-operator' })
    const initial = setArtifactFeedbackNote(createArtifactFeedbackSession(() => 'request-1'), 'Retry this intent.')
    const failed = await submit({ artifact, session: initial, commit: value => sessions.push(value) })
    const succeeded = await submit({ artifact, session: failed.session, commit: value => sessions.push(value) })

    expect(requests).toHaveLength(2)
    expect(requests.map(request => request.request_id)).toEqual(['request-1', 'request-1'])
    expect(sessions.map(value => value.phase)).toEqual(['attempt', 'failure', 'attempt', 'success'])
    expect(sessions[1]).toMatchObject({ phase: 'failure', session: { requestId: 'request-1', note: 'Retry this intent.', error: 'temporary feedback outage' } })
    expect(sessions[3]).toMatchObject({ phase: 'success', session: { requestId: 'request-1', note: 'Retry this intent.', error: '' } })
    expect(succeeded.journey).toEqual([{ type: 'feedback.recorded' }])
    expect(artifact.status).toBe('draft')
  })

  it('keeps preview feedback state across failure and resets only after success', async () => {
    const requests = []
    let state = {
      preview: artifact, previewFeedbackSession: createArtifactFeedbackSession(() => 'request-1'),
      feedback: [], journey: [], message: '', modalStack: [], artifacts: [artifact],
    }
    const randomUUID = vi.fn().mockReturnValue('request-2')
    const controller = createArtifactModalController({
      api: {
        artifactFeedback: vi.fn(async request => {
          requests.push(request)
          if (requests.length === 1) throw new Error('preview feedback unavailable')
          return { event: { event_id: 'event-1', note: request.note } }
        }),
        journey: vi.fn(async () => ({ events: [{ type: 'feedback.recorded' }] })),
      },
      getState: () => state,
      setState: next => { state = next },
      draw: vi.fn(), activateModal: vi.fn(), randomUUID,
      document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })

    await controller.submitPreviewFeedback('Keep preview status stable.')
    expect(state.previewFeedbackSession).toMatchObject({ requestId: 'request-1', note: 'Keep preview status stable.', error: 'preview feedback unavailable' })
    expect(state.preview.status).toBe('draft')

    await controller.submitPreviewFeedback(state.previewFeedbackSession.note)
    expect(requests.map(request => request.request_id)).toEqual(['request-1', 'request-1'])
    expect(state.previewFeedbackSession).toMatchObject({ requestId: 'request-2', note: '', error: '' })
    expect(state.preview.status).toBe('draft')
    expect(randomUUID).toHaveBeenCalledTimes(1)
  })

  it('mints a new preview request when a failed attempted note changes', async () => {
    const requests = []
    let state = {
      preview: artifact, previewFeedbackSession: createArtifactFeedbackSession(() => 'request-1'),
      feedback: [], journey: [], message: '', modalStack: [], artifacts: [artifact],
    }
    const controller = createArtifactModalController({
      api: {
        artifactFeedback: vi.fn(async request => {
          requests.push(request)
          if (requests.length === 1) throw new Error('ambiguous failure')
          return { event: { event_id: 'event-2', note: request.note } }
        }),
        journey: vi.fn(async () => ({ events: [{ type: 'feedback.recorded' }] })),
      },
      getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      randomUUID: () => 'request-2', document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })

    await controller.submitPreviewFeedback('Original attempted note.')
    await controller.submitPreviewFeedback('Edited after failure.')

    expect(requests.map(request => [request.request_id, request.note])).toEqual([
      ['request-1', 'Original attempted note.'], ['request-2', 'Edited after failure.'],
    ])
    expect(state.preview.status).toBe('draft')
  })

  it('preserves a modal edit made while an older feedback request is pending', async () => {
    const response = deferred()
    const randomUUID = vi.fn().mockReturnValueOnce('request-1').mockReturnValueOnce('request-2')
    const initial = setArtifactFeedbackNote(createArtifactFeedbackSession(randomUUID), 'Original note.', randomUUID)
    let state = {
      artifacts: [artifact], feedback: [], journey: [], message: '',
      modalStack: [{ id: 'artifact', artifact, feedbackSession: initial }],
    }
    const controller = createArtifactModalController({
      api: {
        artifactFeedback: vi.fn(() => response.promise),
        journey: vi.fn(async () => ({ events: [{ type: 'feedback.recorded' }] })),
      },
      getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(), randomUUID,
      document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })

    const pending = controller.submitFeedback()
    controller.updateFeedback('Edited while pending.')
    expect(state.modalStack.at(-1).feedbackSession).toMatchObject({ requestId: 'request-2', note: 'Edited while pending.' })

    response.resolve({ event: { event_id: 'event-1', note: 'Original note.' } })
    await pending

    expect(state.modalStack.at(-1).feedbackSession).toMatchObject({
      requestId: 'request-2', note: 'Edited while pending.', saved: null,
    })
    expect(state.feedback).toContainEqual({ event_id: 'event-1', note: 'Original note.' })
    expect(state.modalStack.at(-1).artifact.status).toBe('draft')
  })

  it('preserves a legacy preview edit made while an older request is pending', async () => {
    const response = deferred()
    const randomUUID = vi.fn().mockReturnValueOnce('request-1').mockReturnValueOnce('request-2')
    let state = {
      preview: artifact, previewFeedbackSession: createArtifactFeedbackSession(randomUUID),
      feedback: [], journey: [], message: '', modalStack: [], artifacts: [artifact],
    }
    const controller = createArtifactModalController({
      api: {
        artifactFeedback: vi.fn(() => response.promise),
        journey: vi.fn(async () => ({ events: [{ type: 'feedback.recorded' }] })),
      },
      getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(), randomUUID,
      document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })

    const pending = controller.submitPreviewFeedback('Original preview note.')
    controller.updatePreviewFeedback('Edited preview note.')
    expect(state.previewFeedbackSession).toMatchObject({ requestId: 'request-2', note: 'Edited preview note.' })

    response.resolve({ event: { event_id: 'event-2', note: 'Original preview note.' } })
    await pending

    expect(state.previewFeedbackSession).toMatchObject({ requestId: 'request-2', note: 'Edited preview note.', saved: null })
    expect(state.feedback).toContainEqual({ event_id: 'event-2', note: 'Original preview note.' })
    expect(state.preview.status).toBe('draft')
  })

  it('renders the stored preview note and inline failure', () => {
    const html = renderLegacyArtifacts({
      preview: artifact,
      previewFeedbackSession: { requestId: 'request-1', note: '<keep this note>', error: 'feedback unavailable', saved: null },
      summary: { roots: { knowledge_root: '/knowledge' } }, filteredArtifacts: [],
    })

    expect(html).toContain('&lt;keep this note&gt;')
    expect(html).not.toContain('<keep this note>')
    expect(html).toContain('role="alert"')
    expect(html).toContain('feedback unavailable')
  })
})
