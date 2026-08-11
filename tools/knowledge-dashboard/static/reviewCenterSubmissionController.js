import { freezeSubmissionAttempt } from './viewState.js'
import {
  artifactActionInput, isReadyPreviewBinding, resolveGovernanceActions, reviewRowActionInput,
} from './reviewCenterPresentation.js'
import {
  authoritativeCodes, errorText, isUnknownOutcome, patchSurfaceInline, rebindSurfaceInline,
  refreshState, resultingStatus, sameBinding, surfaceInline, withoutInline, inlineKey,
} from './reviewCenterInlineState.js'

const readyActionSnapshot = ({ state, dialog, input }) => {
  const { surface, artifactId, action, bindingKey } = input
  if (!bindingKey || bindingKey.surface !== surface || bindingKey.artifactId !== artifactId) return null
  const inline = surfaceInline(state, bindingKey)
  const preview = inline?.preview
  const snapshot = preview?.value
  if (!inline || inline.attempt || !inline.rationale?.trim() || preview?.phase !== 'ready') return null
  if (snapshot?.artifact_id !== artifactId || snapshot.digest !== bindingKey.digest
    || snapshot.review?.status !== bindingKey.status || snapshot.version !== bindingKey.version) return null
  const source = surface === 'queue'
    ? state.reviewCenter?.queue?.find(row => row.artifact_id === artifactId && (row.artifact_digest ?? row.digest) === bindingKey.digest)
    : dialog()?.artifact
  if (!source) return null
  const actionInput = surface === 'queue' ? reviewRowActionInput(source) : artifactActionInput(source)
  if (!isReadyPreviewBinding({ queue: actionInput, preview }) || !resolveGovernanceActions(actionInput).includes(action)) return null
  return { inline, snapshot }
}

const refreshedResponses = api => Promise.all([
  api.artifacts(), api.reviewCenter(), api.feedback(), api.journey(), api.summary(),
])

const dispatchAttempt = (api, attempt) => attempt.action === 'promote'
  ? api.promoteArtifact(attempt.binding.artifactId, attempt.payload)
  : api.reviewArtifact(attempt.binding.artifactId, attempt.payload)

const recoverAuthoritative = async (context, identity, attempt, error) => {
  const { api, getState, commit } = context
  const inline = surfaceInline(getState(), identity)
  try {
    const [preview, responses] = await Promise.all([
      api.preview(identity.artifactId), refreshedResponses(api),
    ])
    if (surfaceInline(getState(), identity)?.attempt?.requestId !== attempt.requestId) return
    const refreshed = refreshState(getState(), responses)
    const patch = {
      preview: { phase: 'ready', value: preview },
      rationale: sameBinding(attempt.binding, preview) ? inline.rationale : '', attempt: undefined,
      message: { text: errorText(error), retryable: false },
    }
    if (identity.surface !== 'queue') return commit(rebindSurfaceInline(refreshed, identity, preview, patch))
    const row = responses[1].queue?.find(item => item.artifact_id === preview.artifact_id && (item.artifact_digest ?? item.digest) === preview.digest)
    if (row && isReadyPreviewBinding({ queue: row, preview: patch.preview })) {
      commit(rebindSurfaceInline(refreshed, identity, preview, patch))
      return
    }
    commit(withoutInline(refreshed, inlineKey(identity.artifactId, identity.digest)))
  } catch (refreshError) {
    if (surfaceInline(getState(), identity)?.attempt?.requestId !== attempt.requestId) return
    commit(patchSurfaceInline(getState(), identity, {
      preview: { phase: 'error', value: null, error: errorText(refreshError) },
      attempt: undefined, message: { text: errorText(refreshError), retryable: false },
    }))
  }
}

const completeAttempt = async (context, identity, attempt, mutationResult) => {
  const { api, getState, commit, focus } = context
  const [preview, responses] = await Promise.all([
    api.preview(identity.artifactId), refreshedResponses(api),
  ])
  if (surfaceInline(getState(), identity)?.attempt?.requestId !== attempt.requestId) return
  const refreshed = refreshState(getState(), responses, mutationResult)
  const patch = {
    preview: { phase: 'ready', value: preview }, rationale: '', attempt: undefined,
    message: { text: `Resulting status: ${resultingStatus[attempt.action]}`, retryable: false },
  }
  commit(rebindSurfaceInline(refreshed, identity, preview, patch))
  focus(identity.surface === 'queue' ? 'review-center-tab-queue' : 'modal-close')
}

const runInlineAttempt = async (context, identity, attempt) => {
  const { api, getState, commit } = context
  commit(patchSurfaceInline(getState(), identity, {
    attempt, message: { text: 'Submitting durable review action…', retryable: false },
  }))
  try {
    const mutationResult = await dispatchAttempt(api, attempt)
    if (surfaceInline(getState(), identity)?.attempt?.requestId !== attempt.requestId) return
    await completeAttempt(context, identity, attempt, mutationResult)
  } catch (error) {
    if (surfaceInline(getState(), identity)?.attempt?.requestId !== attempt.requestId) return
    if (authoritativeCodes.has(error?.code)) return recoverAuthoritative(context, identity, attempt, error)
    const retryable = isUnknownOutcome(error)
    commit(patchSurfaceInline(getState(), identity, {
      attempt: retryable ? attempt : undefined, message: { text: errorText(error), retryable },
    }))
  }
}

const submitInlineAction = async (context, input) => {
  const ready = readyActionSnapshot({ state: context.getState(), dialog: context.dialog, input })
  if (!ready) return
  const attempt = freezeSubmissionAttempt({
    action: input.action, rationale: ready.inline.rationale,
    snapshot: ready.snapshot, requestId: context.randomUUID(),
  })
  await runInlineAttempt(context, { surface: input.surface, ...attempt.binding }, attempt)
}

const retryInlineAction = async (context, { bindingKey }) => {
  const inline = surfaceInline(context.getState(), bindingKey)
  if (!inline?.attempt || inline.message?.retryable !== true) return
  await runInlineAttempt(context, { surface: bindingKey.surface, ...inline.attempt.binding }, inline.attempt)
}

export const createReviewCenterSubmissionController = options => {
  const context = Object.freeze({ ...options })
  return Object.freeze({
    submitInlineAction: input => submitInlineAction(context, input),
    retryInlineAction: input => retryInlineAction(context, input),
  })
}
