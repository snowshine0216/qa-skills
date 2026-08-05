import { artifactModal, openModal } from './viewState.js'
import { clearOperationError, setOperationError } from './operationState.js'

const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })
const patchTopModal = (state, patch) => replaceTopModal(state, { ...state.modalStack.at(-1), ...patch })
const errorMessage = error => error instanceof Error ? error.message : String(error)

export const createArtifactFeedbackSession = randomUUID => Object.freeze({
  requestId: randomUUID(), note: '', error: '', saved: null, attemptedPayload: null,
})

export const setArtifactFeedbackNote = (session, note, randomUUID) => {
  const changedAttempt = session.attemptedPayload && session.attemptedPayload.note !== note
  return Object.freeze({
    ...session, requestId: changedAttempt ? randomUUID() : session.requestId,
    note, error: '', saved: null, attemptedPayload: changedAttempt ? null : session.attemptedPayload ?? null,
  })
}

export const validateArtifactFeedback = session => session.note?.trim()
  ? Object.freeze({ valid: true, session })
  : Object.freeze({ valid: false, session: Object.freeze({ ...session, error: 'Feedback is required.' }) })

export const failArtifactFeedback = (session, error) => Object.freeze({ ...session, error: errorMessage(error), saved: null })

export const completeArtifactFeedback = (session, saved) => Object.freeze({ ...session, error: '', saved })

export const buildArtifactFeedbackRequest = ({ artifact, session, reviewer }) => Object.freeze({
  request_id: session.requestId,
  artifact_id: artifact.artifact_id,
  artifact_digest: artifact.digest,
  reviewer,
  note: session.note,
})

export const markArtifactFeedbackAttempt = ({ artifact, session, reviewer }) => {
  const request = buildArtifactFeedbackRequest({ artifact, session, reviewer })
  return Object.freeze({ request, session: Object.freeze({ ...session, error: '', attemptedPayload: request }) })
}

export const createArtifactFeedbackSubmitter = ({ api, reviewer }) => async ({ artifact, session, commit }) => {
  const validation = validateArtifactFeedback(session)
  if (!validation.valid) {
    const result = Object.freeze({ phase: 'validation', session: validation.session })
    commit(result)
    return result
  }
  const attempt = markArtifactFeedbackAttempt({ artifact, session: validation.session, reviewer })
  commit(Object.freeze({ phase: 'attempt', session: attempt.session }))
  let saved
  let journey
  try {
    saved = await api.artifactFeedback(attempt.request)
    journey = (await api.journey()).events
  } catch (error) {
    const result = Object.freeze({ phase: 'failure', session: failArtifactFeedback(attempt.session, error) })
    commit(result)
    return result
  }
  const result = Object.freeze({ phase: 'success', session: completeArtifactFeedback(attempt.session, saved), saved, journey })
  commit(result)
  return result
}

const mergeFeedback = (events, event) => [...events.filter(item => item.event_id !== event.event_id), event]

export const applyArtifactFeedbackSuccess = ({
  state, saved, journey, feedbackSession, submittedArtifact, submittedRequestId,
}) => {
  const modal = state.modalStack.at(-1)
  const sourceArtifact = submittedArtifact ?? modal?.artifact
  const requestId = submittedRequestId ?? feedbackSession?.requestId ?? modal?.feedbackSession?.requestId
  const next = {
    ...state,
    feedback: mergeFeedback(state.feedback, saved.event),
    journey,
    message: `Feedback recorded; ${sourceArtifact?.status ?? 'artifact'} status is unchanged.`,
  }
  const matches = modal?.artifact?.artifact_id === sourceArtifact?.artifact_id
    && modal?.feedbackSession?.requestId === requestId
  if (!matches) return next
  const completedSession = feedbackSession ?? completeArtifactFeedback(modal.feedbackSession, saved)
  return replaceTopModal(next, { ...modal, feedbackSession: completedSession })
}

const applyReviewSuccess = ({ state, result, journey }) => {
  const modal = state.modalStack.at(-1)
  const status = result.review.status
  const artifact = { ...modal.artifact, status, review: result.review }
  return replaceTopModal({
    ...state,
    artifacts: state.artifacts.map(item => item.artifact_id === artifact.artifact_id ? { ...item, status } : item),
    journey,
    message: result.event.summary,
  }, { ...modal, artifact, reviewMode: null, reviewReason: '', reviewError: '' })
}

export const createArtifactModalController = ({ api, getState, setState, draw, activateModal, randomUUID, document, window }) => {
  const sources = Object.freeze({ open: 'artifact:open', review: 'artifact:review' })
  const commit = next => { setState(next); draw() }
  const focus = selector => document.querySelector(selector)?.focus()
  const patch = values => commit(patchTopModal(getState(), values))
  const session = () => createArtifactFeedbackSession(randomUUID)
  const submitFeedbackIntent = createArtifactFeedbackSubmitter({ api, reviewer: 'local-operator' })
  const begin = source => {
    const started = clearOperationError(getState(), source)
    if (started !== getState()) commit(started)
  }
  const isCurrentModalRequest = requestId => getState().modalStack.at(-1)?.feedbackSession?.requestId === requestId
  const isCurrentPreviewRequest = requestId => getState().previewFeedbackSession?.requestId === requestId

  const open = async (trigger, id) => {
    begin(sources.open)
    try {
      const artifact = await api.preview(id)
      const modal = artifactModal({ artifact, feedbackSession: session(), triggerId: trigger.id, scrollY: window.scrollY })
      const state = clearOperationError(getState(), sources.open)
      commit(openModal({ ...state, inventory: { ...state.inventory, selectedArtifactId: id } }, modal))
      activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger, scrollY: window.scrollY })
    } catch (error) { commit(setOperationError(getState(), sources.open, error)) }
  }

  const selectTab = tab => {
    patch({ tab })
    focus(`[data-action="artifact-tab"][data-tab="${tab}"]`)
  }

  const updateFeedback = note => patch({ feedbackSession: setArtifactFeedbackNote(getState().modalStack.at(-1).feedbackSession, note, randomUUID) })

  const submitFeedback = async () => {
    const modal = getState().modalStack.at(-1)
    const result = await submitFeedbackIntent({
      artifact: modal.artifact,
      session: modal.feedbackSession,
      commit: value => {
        if (value.phase === 'success') {
          const currentSession = getState().modalStack.at(-1)?.feedbackSession
          const feedbackSession = currentSession?.requestId === value.session.requestId ? value.session : currentSession
          commit(applyArtifactFeedbackSuccess({
            state: getState(), saved: value.saved, journey: value.journey, feedbackSession,
            submittedArtifact: modal.artifact, submittedRequestId: value.session.requestId,
          }))
          return
        }
        if (value.phase !== 'failure' || isCurrentModalRequest(value.session.requestId)) patch({ feedbackSession: value.session })
      },
    })
    focus(result.phase === 'success' && isCurrentModalRequest(result.session.requestId) ? '#modal-close' : '#artifact-feedback-note')
  }

  const submitReview = async (action, reason = '') => {
    begin(sources.review)
    try {
      const artifact = getState().modalStack.at(-1).artifact
      const result = await api.reviewArtifact(artifact.artifact_id, { action, reviewer: 'local-operator', reason, expected_digest: artifact.digest })
      const journey = (await api.journey()).events
      commit(applyReviewSuccess({ state: clearOperationError(getState(), sources.review), result, journey }))
      focus(action === 'request-changes' ? '#retract-change-request' : '#modal-close')
    } catch (error) { commit(setOperationError(getState(), sources.review, error)) }
  }

  const submitChangeRequest = () => {
    const modal = getState().modalStack.at(-1)
    if (!(modal.reviewReason ?? '').trim()) { patch({ reviewError: 'A change request is required.' }); focus('#change-request-reason'); return }
    return submitReview('request-changes', modal.reviewReason)
  }

  const selectPreview = async id => {
    const artifact = await api.preview(id)
    commit({ ...getState(), preview: artifact, previewFeedbackSession: session(), hierarchyLabelMode: 'expanded', message: '' })
  }

  const updatePreviewFeedback = note => {
    const state = getState()
    const current = state.previewFeedbackSession ?? session()
    commit({ ...state, previewFeedbackSession: setArtifactFeedbackNote(current, note, randomUUID) })
  }

  const submitPreviewFeedback = async note => {
    const state = getState()
    const current = setArtifactFeedbackNote(state.previewFeedbackSession ?? session(), note, randomUUID)
    return submitFeedbackIntent({
      artifact: state.preview,
      session: current,
      commit: value => {
        if (value.phase === 'success') {
          const active = isCurrentPreviewRequest(value.session.requestId)
          const latest = getState()
          commit({
            ...latest, feedback: mergeFeedback(latest.feedback, value.saved.event), journey: value.journey,
            previewFeedbackSession: active ? session() : latest.previewFeedbackSession,
            message: `Feedback queued for ${state.preview.digest}; ${state.preview.status} status is unchanged and apply-feedback remains required.`,
          })
          return
        }
        if (value.phase !== 'failure' || isCurrentPreviewRequest(value.session.requestId)) {
          commit({ ...getState(), previewFeedbackSession: value.session })
        }
      },
    })
  }

  return Object.freeze({
    open, selectTab, updateFeedback, submitFeedback, submitReview, submitChangeRequest, selectPreview,
    updatePreviewFeedback, submitPreviewFeedback,
    showChangeRequest: () => { patch({ reviewMode: 'request', reviewReason: '', reviewError: '' }); focus('#change-request-reason') },
    cancelChangeRequest: () => patch({ reviewMode: null, reviewReason: '', reviewError: '' }),
    updateChangeRequest: reviewReason => patch({ reviewReason, reviewError: '' }),
  })
}
