import { artifactModal, openModal } from './viewState.js'

const replaceTopModal = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })
const patchTopModal = (state, patch) => replaceTopModal(state, { ...state.modalStack.at(-1), ...patch })
const errorMessage = error => error instanceof Error ? error.message : String(error)

export const createArtifactFeedbackSession = randomUUID => Object.freeze({
  requestId: randomUUID(), note: '', error: '', saved: null,
})

export const setArtifactFeedbackNote = (session, note) => Object.freeze({ ...session, note, error: '' })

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

const mergeFeedback = (events, event) => [...events.filter(item => item.event_id !== event.event_id), event]

export const applyArtifactFeedbackSuccess = ({ state, saved, journey }) => {
  const modal = state.modalStack.at(-1)
  const feedbackSession = completeArtifactFeedback(modal.feedbackSession, saved)
  return replaceTopModal({
    ...state,
    feedback: mergeFeedback(state.feedback, saved.event),
    journey,
    message: `Feedback recorded; ${modal.artifact.status} status is unchanged.`,
  }, { ...modal, feedbackSession })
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
  const commit = next => { setState(next); draw() }
  const focus = selector => document.querySelector(selector)?.focus()
  const patch = values => commit(patchTopModal(getState(), values))
  const session = () => createArtifactFeedbackSession(randomUUID)
  const sendFeedback = (artifact, feedbackSession) => api.artifactFeedback(buildArtifactFeedbackRequest({ artifact, session: feedbackSession, reviewer: 'local-operator' }))

  const open = async (trigger, id) => {
    try {
      const artifact = await api.preview(id)
      const modal = artifactModal({ artifact, feedbackSession: session(), triggerId: trigger.id, scrollY: window.scrollY })
      commit(openModal({ ...getState(), error: '', inventory: { ...getState().inventory, selectedArtifactId: id } }, modal))
      activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#modal-close', trigger, scrollY: window.scrollY })
    } catch (error) { commit({ ...getState(), error: errorMessage(error) }) }
  }

  const selectTab = tab => {
    patch({ tab })
    focus(`[data-action="artifact-tab"][data-tab="${tab}"]`)
  }

  const updateFeedback = note => patch({ feedbackSession: setArtifactFeedbackNote(getState().modalStack.at(-1).feedbackSession, note) })

  const submitFeedback = async () => {
    const modal = getState().modalStack.at(-1)
    const validation = validateArtifactFeedback(modal.feedbackSession)
    if (!validation.valid) { patch({ feedbackSession: validation.session }); focus('#artifact-feedback-note'); return }
    try {
      const saved = await sendFeedback(modal.artifact, validation.session)
      const journey = (await api.journey()).events
      commit(applyArtifactFeedbackSuccess({ state: getState(), saved, journey }))
      focus('#modal-close')
    } catch (error) { patch({ feedbackSession: failArtifactFeedback(validation.session, error) }); focus('#artifact-feedback-note') }
  }

  const submitReview = async (action, reason = '') => {
    try {
      const artifact = getState().modalStack.at(-1).artifact
      const result = await api.reviewArtifact(artifact.artifact_id, { action, reviewer: 'local-operator', reason, expected_digest: artifact.digest })
      const journey = (await api.journey()).events
      commit(applyReviewSuccess({ state: getState(), result, journey }))
      focus(action === 'request-changes' ? '#retract-change-request' : '#modal-close')
    } catch (error) { commit({ ...getState(), error: errorMessage(error) }) }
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

  const submitPreviewFeedback = async note => {
    const state = getState()
    const current = setArtifactFeedbackNote(state.previewFeedbackSession ?? session(), note)
    const validation = validateArtifactFeedback(current)
    if (!validation.valid) { commit({ ...state, previewFeedbackSession: validation.session }); return }
    const saved = await sendFeedback(state.preview, validation.session)
    const journey = (await api.journey()).events
    commit({
      ...getState(), feedback: mergeFeedback(getState().feedback, saved.event), journey,
      previewFeedbackSession: session(), message: `Feedback queued for ${state.preview.digest}; apply-feedback remains required.`,
    })
  }

  return Object.freeze({
    open, selectTab, updateFeedback, submitFeedback, submitReview, submitChangeRequest, selectPreview, submitPreviewFeedback,
    showChangeRequest: () => { patch({ reviewMode: 'request', reviewReason: '', reviewError: '' }); focus('#change-request-reason') },
    cancelChangeRequest: () => patch({ reviewMode: null, reviewReason: '', reviewError: '' }),
    updateChangeRequest: reviewReason => patch({ reviewReason, reviewError: '' }),
  })
}
