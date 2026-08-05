import { describe, expect, it, vi } from 'vitest'
import {
  applyArtifactFeedbackSuccess,
  buildArtifactFeedbackRequest,
  completeArtifactFeedback,
  createArtifactFeedbackSession,
  failArtifactFeedback,
  setArtifactFeedbackNote,
  validateArtifactFeedback,
} from '../static/artifactModalController.js'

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
})
