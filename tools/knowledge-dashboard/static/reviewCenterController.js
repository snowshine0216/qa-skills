import { freezeSubmissionAttempt } from './viewState.js'
import {
  artifactActionInput, isReadyPreviewBinding, resolveGovernanceActions, reviewRowActionInput,
} from './reviewCenterPresentation.js'

const statusFor = Object.freeze({
  promote: 'Published', approve: 'Needs process', 'request-changes': 'Changes requested', 'retract-change-request': 'Needs review', reject: 'Rejected',
})
const errorText = error => error instanceof Error ? error.message : String(error)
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
const authoritativeCodes = new Set(['REVIEW_STALE', 'PROMOTION_STALE', 'REVIEW_PROMOTION_CONFLICT', 'REVIEW_REQUEST_CONFLICT'])
const transportCodes = new Set([
  'ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED', 'ECONNREFUSED', 'ENOTFOUND', 'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET',
])
const isUnknownOutcome = error => error?.status == null && (
  error?.unknownOutcome === true
  || error?.name === 'AbortError'
  || transportCodes.has(error?.code)
  || /network|timed? ?out|timeout|connection (?:closed|reset)|socket|failed to fetch|fetch failed|load failed/i.test(errorText(error))
)
const sameBinding = (binding, snapshot) => binding.artifactId === snapshot?.artifact_id
  && binding.digest === snapshot?.digest
  && binding.status === snapshot?.review?.status
  && binding.version === snapshot?.version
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
  api, getState, setState, draw, document, randomUUID = () => crypto.randomUUID(), openArtifact: openArtifactHandler,
}) => {
  let inlineRequest = 0
  const inlineRequests = new Map()
  const commit = next => { setState(next); draw() }
  const dialog = () => getState().modalStack.at(-1)
  const focus = id => document.getElementById(id)?.focus({ preventScroll: true })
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
  const surfaceInline = ({ surface, artifactId, digest }) => {
    if (surface === 'queue') return inlineByKey(getState())[inlineKey(artifactId, digest)]
    const modal = dialog()
    return modal?.id === 'artifact' && modal.artifact?.artifact_id === artifactId && modal.artifact?.digest === digest
      ? modal.inlineReview : undefined
  }
  const patchSurfaceInline = (state, identity, patch) => {
    if (identity.surface === 'queue') return withInline(state, inlineKey(identity.artifactId, identity.digest), patch)
    const modal = state.modalStack.at(-1)
    if (modal?.id !== 'artifact' || modal.artifact?.artifact_id !== identity.artifactId || modal.artifact?.digest !== identity.digest) return state
    return patchTop(state, { inlineReview: { ...(modal.inlineReview ?? {}), ...patch } })
  }
  const clearSurfaceInline = (state, identity, message, preview) => {
    if (identity.surface === 'queue') return withoutInline(state, inlineKey(identity.artifactId, identity.digest))
    const modal = state.modalStack.at(-1)
    if (modal?.id !== 'artifact' || modal.artifact?.artifact_id !== identity.artifactId) return state
    const artifact = preview ?? modal.artifact
    return patchTop(state, {
      artifact,
      inlineReview: { preview: { phase: 'ready', value: artifact }, rationale: '', attempt: undefined, message },
    })
  }
  const updateInlineRationale = (...args) => {
    const [surface, id, digest, rationale] = args.length === 4 ? args : ['queue', ...args]
    if (surfaceInline({ surface, artifactId: id, digest })?.attempt) return
    commit(patchSurfaceInline(getState(), { surface, artifactId: id, digest }, { rationale, message: undefined }))
  }
  const readyActionSnapshot = ({ surface, artifactId, action, bindingKey }) => {
    if (!bindingKey || bindingKey.surface !== surface || bindingKey.artifactId !== artifactId) return null
    const inline = surfaceInline(bindingKey)
    const preview = inline?.preview
    const snapshot = preview?.value
    if (!inline || inline.attempt || !inline.rationale?.trim() || preview?.phase !== 'ready') return null
    if (snapshot?.artifact_id !== artifactId || snapshot.digest !== bindingKey.digest
      || snapshot.review?.status !== bindingKey.status || snapshot.version !== bindingKey.version) return null
    const source = surface === 'queue'
      ? getState().reviewCenter?.queue?.find(row => row.artifact_id === artifactId && (row.artifact_digest ?? row.digest) === bindingKey.digest)
      : dialog()?.artifact
    if (!source) return null
    const input = surface === 'queue' ? reviewRowActionInput(source) : artifactActionInput(source)
    if (!isReadyPreviewBinding({ queue: input, preview }) || !resolveGovernanceActions(input).includes(action)) return null
    return { inline, snapshot }
  }
  const dispatchAttempt = (attempt) => attempt.action === 'promote'
    ? api.promoteArtifact(attempt.binding.artifactId, attempt.payload)
    : api.reviewArtifact(attempt.binding.artifactId, attempt.payload)
  const recoverAuthoritative = async (identity, attempt, error) => {
    const inline = surfaceInline(identity)
    try {
      const [preview, artifacts, reviewCenter, feedback, journey, summary] = await Promise.all([
        api.preview(identity.artifactId), api.artifacts(), api.reviewCenter(), api.feedback(), api.journey(), api.summary(),
      ])
      if (surfaceInline(identity)?.attempt?.requestId !== attempt.requestId) return
      const rationale = sameBinding(attempt.binding, preview) ? inline.rationale : ''
      const message = { text: errorText(error), retryable: false }
      const refreshed = refreshState(getState(), [artifacts, reviewCenter, feedback, journey, summary])
      if (identity.surface === 'queue') {
        const withoutOld = withoutInline(refreshed, inlineKey(identity.artifactId, identity.digest))
        const row = reviewCenter.queue?.find(item => item.artifact_id === preview.artifact_id && (item.artifact_digest ?? item.digest) === preview.digest)
        const rebound = row && isReadyPreviewBinding({ queue: row, preview: { phase: 'ready', value: preview } })
          ? withInline(withoutOld, inlineKey(preview.artifact_id, preview.digest), {
              preview: { phase: 'ready', value: preview }, rationale, attempt: undefined, message,
            })
          : withoutOld
        commit(rebound)
        return
      }
      commit({
        ...refreshed,
        modalStack: refreshed.modalStack.map(modal => modal.id === 'artifact' && modal.artifact?.artifact_id === preview.artifact_id
          ? { ...modal, artifact: preview, inlineReview: {
              preview: { phase: 'ready', value: preview }, rationale, attempt: undefined, message,
            } }
          : modal),
      })
    } catch (refreshError) {
      if (surfaceInline(identity)?.attempt?.requestId !== attempt.requestId) return
      commit(patchSurfaceInline(getState(), identity, {
        preview: { phase: 'error', value: null, error: errorText(refreshError) },
        attempt: undefined, message: { text: errorText(refreshError), retryable: false },
      }))
    }
  }
  const runInlineAttempt = async (identity, attempt) => {
    commit(patchSurfaceInline(getState(), identity, {
      attempt, message: { text: 'Submitting durable review action…', retryable: false },
    }))
    try {
      const mutationResult = await dispatchAttempt(attempt)
      if (surfaceInline(identity)?.attempt?.requestId !== attempt.requestId) return
      const [responses, preview] = await Promise.all([
        Promise.all([api.artifacts(), api.reviewCenter(), api.feedback(), api.journey(), api.summary()]),
        identity.surface === 'inventory' ? api.preview(identity.artifactId) : Promise.resolve(null),
      ])
      if (surfaceInline(identity)?.attempt?.requestId !== attempt.requestId) return
      const refreshed = refreshState(getState(), responses, mutationResult)
      commit(clearSurfaceInline(refreshed, identity, { text: `Resulting status: ${statusFor[attempt.action]}`, retryable: false }, preview))
      focus(identity.surface === 'queue' ? 'review-center-tab-queue' : 'modal-close')
    } catch (error) {
      if (surfaceInline(identity)?.attempt?.requestId !== attempt.requestId) return
      if (authoritativeCodes.has(error?.code)) {
        await recoverAuthoritative(identity, attempt, error)
        return
      }
      const retryable = isUnknownOutcome(error)
      commit(patchSurfaceInline(getState(), identity, {
        attempt: retryable ? attempt : undefined,
        message: { text: errorText(error), retryable },
      }))
    }
  }
  const submitInlineAction = async input => {
    const ready = readyActionSnapshot(input)
    if (!ready) return
    const attempt = freezeSubmissionAttempt({
      action: input.action, rationale: ready.inline.rationale,
      snapshot: ready.snapshot, requestId: randomUUID(),
    })
    const identity = { surface: input.surface, ...attempt.binding }
    await runInlineAttempt(identity, attempt)
  }
  const retryInlineAction = async ({ bindingKey }) => {
    const inline = surfaceInline(bindingKey)
    if (!inline?.attempt || inline.message?.retryable !== true) return
    const identity = { surface: bindingKey.surface, ...inline.attempt.binding }
    await runInlineAttempt(identity, inline.attempt)
  }
  const invalidatePreview = () => undefined
  return Object.freeze({ selectTab, updateFilters, openArtifact, invalidatePreview,
    toggleQueueContent, retryQueueContent, updateInlineRationale, submitInlineAction, retryInlineAction })
}
