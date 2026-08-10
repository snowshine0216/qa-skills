import { closeTopModal, openModal } from './viewState.js'

const statusFor = Object.freeze({
  promote: 'Published', approve: 'Needs process', 'request-changes': 'Changes requested', 'retract-change-request': 'Needs review', reject: 'Rejected', feedback: 'Status unchanged',
})
const errorText = error => error instanceof Error ? error.message : String(error)
const actionRequest = ({ action, artifact, comment, requestId }) => ({
  action, actor: 'local-operator', comment: comment.trim(), expected_digest: artifact.digest,
  expected_status: artifact.review?.status ?? artifact.status, expected_version: artifact.version, request_id: requestId,
})
const feedbackRequest = ({ artifact, comment, requestId }) => ({
  request_id: requestId, artifact_id: artifact.artifact_id, artifact_digest: artifact.digest,
  reviewer: 'local-operator', note: comment.trim(),
})
const promotionRequest = ({ artifact, comment, requestId }) => ({
  actor: 'local-operator', comment: comment.trim(), expected_digest: artifact.digest,
  expected_version: artifact.version, request_id: requestId,
})
const replaceTop = (state, modal) => ({ ...state, modalStack: [...state.modalStack.slice(0, -1), modal] })
const patchTop = (state, values) => replaceTop(state, { ...state.modalStack.at(-1), ...values })
const inlineKey = (id, digest) => [id, digest].join('\u0000')
const inlineByKey = state => state.reviewCenterView?.inlineByKey ?? {}
const withInline = (state, key, patch) => ({
  ...state,
  reviewCenterView: {
    ...state.reviewCenterView,
    inlineByKey: { ...inlineByKey(state), [key]: { ...(inlineByKey(state)[key] ?? {}), ...patch } },
  },
})
const withoutInline = (state, key) => {
  const { [key]: omitted, ...remaining } = inlineByKey(state)
  return { ...state, reviewCenterView: { ...state.reviewCenterView, inlineByKey: remaining } }
}
const refreshState = (state, responses, mutationResult) => {
  const [artifacts, reviewCenter, feedback, journey, summary] = responses
  const refreshedArtifact = modal => {
    if (modal.id !== 'artifact') return modal
    const catalogArtifact = artifacts.artifacts.find(item => item.artifact_id === modal.artifact.artifact_id) ?? modal.artifact
    const review = mutationResult?.review ?? catalogArtifact.review ?? modal.artifact.review
    return { ...modal, artifact: { ...catalogArtifact, ...(review ? { status: review.status, review } : {}) } }
  }
  return { ...state, artifacts: artifacts.artifacts, modalStack: state.modalStack.map(refreshedArtifact), reviewCenter, feedback: feedback.events, journey: journey.events, summary,
    message: 'Review Center refreshed with the durable action result.' }
}

export const createReviewCenterController = ({
  api, getState, setState, draw, activateModal, deactivateModal = () => {}, document, randomUUID = () => crypto.randomUUID(), openArtifact: openArtifactHandler,
}) => {
  let previewRequest = 0
  let inlineRequest = 0
  const inlineRequests = new Map()
  const commit = next => { setState(next); draw() }
  const dialog = () => getState().modalStack.at(-1)
  const focus = id => document.getElementById(id)?.focus({ preventScroll: true })
  const ownsSubmission = modal => {
    const current = dialog()
    return current?.id === 'review-action' && current.requestId === modal.requestId && current.submitting
  }
  const closeDialog = () => {
    const modal = dialog()
    if (modal?.id !== 'review-action' || modal.submitting) return
    previewRequest += 1
    commit(closeTopModal(getState()))
    deactivateModal()
    focus(modal.triggerId)
  }
  const selectTab = tab => commit({ ...getState(), reviewCenterView: { ...getState().reviewCenterView, tab } })
  const updateFilters = filters => commit({ ...getState(), reviewCenterView: {
    ...getState().reviewCenterView, filters: { ...getState().reviewCenterView.filters, ...filters },
  } })
  const openArtifact = async (trigger, id) => openArtifactHandler?.(trigger, id)
  const loadQueueContent = async (id, digest) => {
    const key = inlineKey(id, digest)
    const request = ++inlineRequest
    inlineRequests.set(key, request)
    commit(withInline(getState(), key, { preview: { phase: 'loading', value: null, error: '', request } }))
    try {
      const preview = await api.preview(id)
      if (inlineRequests.get(key) !== request) return
      if (preview.digest !== digest) {
        const invalidated = withoutInline(getState(), key)
        commit(withInline(invalidated, key, {
          preview: { phase: 'error', value: null, error: 'Preview changed; retry against the latest digest.', request, stale: true },
        }))
        return
      }
      commit(withInline(getState(), key, { preview: { phase: 'ready', value: preview, error: '', request } }))
    } catch (error) {
      if (inlineRequests.get(key) !== request) return
      commit(withInline(getState(), key, { preview: { phase: 'error', value: null, error: errorText(error), request } }))
    }
  }
  const toggleQueueContent = (id, digest) => {
    const key = inlineKey(id, digest)
    const current = inlineByKey(getState())[key]
    if (current?.preview?.phase) {
      inlineRequests.set(key, ++inlineRequest)
      const { preview, ...preserved } = current
      const state = withoutInline(getState(), key)
      commit(Object.keys(preserved).length ? withInline(state, key, preserved) : state)
      return Promise.resolve()
    }
    return loadQueueContent(id, digest)
  }
  const retryQueueContent = (id, digest) => loadQueueContent(id, digest)
  const updateInlineRationale = (id, digest, rationale) => commit(withInline(getState(), inlineKey(id, digest), { rationale }))
  const openActionDialog = async (trigger, id, action, sourceInlineKey) => {
    const owner = ++previewRequest
    try {
      const artifact = await api.preview(id)
      if (owner !== previewRequest) return
      const key = inlineKey(id, artifact.digest)
      const comment = sourceInlineKey === key ? inlineByKey(getState())[key]?.rationale ?? '' : ''
      const modal = { id: 'review-action', action, artifact, resulting_status: statusFor[action] ?? 'Status updated',
        comment, inlineKey: sourceInlineKey === key ? key : null, error: '', stale: false, submitting: false, triggerId: trigger.id, requestId: randomUUID(), scrollY: globalThis.scrollY }
      commit(openModal(getState(), modal))
      activateModal({ dialog: document.querySelector('[role="dialog"]'), initialFocus: '#review-action-comment', trigger, scrollY: modal.scrollY })
    } catch (error) {
      if (owner === previewRequest) commit({ ...getState(), error: `Review preview unavailable: ${errorText(error)}`, errorSource: 'review-center-preview' })
    }
  }
  const invalidatePreview = () => { previewRequest += 1 }
  const updateComment = comment => {
    const current = dialog()
    if (current?.id === 'review-action' && !current.submitting) commit(patchTop(getState(), { comment, error: '' }))
  }
  const mutation = modal => modal.action === 'feedback'
    ? api.artifactFeedback(feedbackRequest({ artifact: modal.artifact, comment: modal.comment, requestId: modal.requestId }))
    : modal.action === 'promote'
      ? api.promoteArtifact(modal.artifact.artifact_id, promotionRequest({ artifact: modal.artifact, comment: modal.comment, requestId: modal.requestId }))
      : api.reviewArtifact(modal.artifact.artifact_id, actionRequest({ action: modal.action, artifact: modal.artifact, comment: modal.comment, requestId: modal.requestId }))
  const confirmAction = async () => {
    const modal = dialog()
    if (modal?.id !== 'review-action') return
    if (modal.submitting) return
    if (!modal.comment.trim()) { commit(patchTop(getState(), { error: 'A comment is required.', submitting: false })); focus('review-action-comment'); return }
    commit(patchTop(getState(), { error: '', submitting: true }))
    try {
      const mutationResult = await mutation(modal)
      if (!ownsSubmission(modal)) return
      const responses = await Promise.all([api.artifacts(), api.reviewCenter(), api.feedback(), api.journey(), api.summary()])
      if (!ownsSubmission(modal)) return
      const triggerId = modal.triggerId
      const refreshed = refreshState(getState(), responses, mutationResult)
      commit(closeTopModal(modal.inlineKey ? withoutInline(refreshed, modal.inlineKey) : refreshed))
      deactivateModal()
      focus('review-center-tab-queue')
    } catch (error) {
      if (!ownsSubmission(modal)) return
      const stale = ['REVIEW_STALE', 'PROMOTION_STALE', 'REVIEW_PROMOTION_CONFLICT', 'FEEDBACK_STALE', 'REVIEW_REQUEST_CONFLICT'].includes(error?.code)
      commit(patchTop(getState(), { error: errorText(error), stale, submitting: false }))
      focus('review-action-comment')
    }
  }
  const refreshStale = async () => {
    const modal = dialog()
    if (modal?.id !== 'review-action' || !modal.stale) return
    const owner = ++previewRequest
    try {
      const artifact = await api.preview(modal.artifact.artifact_id)
      const current = dialog()
      if (owner !== previewRequest || current?.id !== 'review-action' || current.requestId !== modal.requestId || !current.stale) return
      commit(patchTop(getState(), { artifact, comment: '', error: '', stale: false, requestId: randomUUID() }))
      focus('review-action-comment')
    } catch (error) {
      const current = dialog()
      if (owner !== previewRequest || current?.id !== 'review-action' || current.requestId !== modal.requestId) return
      commit(patchTop(getState(), { error: errorText(error), stale: true, submitting: false }))
      focus('review-action-comment')
    }
  }
  return Object.freeze({ selectTab, updateFilters, openArtifact, openActionDialog, updateComment, confirmAction, closeDialog, refreshStale, invalidatePreview,
    toggleQueueContent, retryQueueContent, updateInlineRationale })
}
