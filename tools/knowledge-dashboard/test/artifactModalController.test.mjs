import { describe, expect, it, vi } from 'vitest'
import {
  applyArtifactFeedbackSuccess,
  buildArtifactFeedbackRequest,
  completeArtifactFeedback,
  createArtifactFeedbackSubmitter,
  createArtifactFeedbackSession,
  createArtifactModalController,
  failArtifactFeedback,
  setArtifactFeedbackNote,
  validateArtifactFeedback,
} from '../static/artifactModalController.js'
import { artifacts as renderLegacyArtifacts } from '../static/renderEvidence.js'

const artifact = Object.freeze({ artifact_id: 'domain:fixture', digest: 'sha256:fixture', status: 'draft' })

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
    expect(sessions[0]).toMatchObject({ phase: 'failure', session: { requestId: 'request-1', note: 'Retry this intent.', error: 'temporary feedback outage' } })
    expect(sessions[1]).toMatchObject({ phase: 'success', session: { requestId: 'request-1', note: 'Retry this intent.', error: '' } })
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
