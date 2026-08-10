const transportCodes = new Set([
  'ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED', 'ECONNREFUSED', 'ENOTFOUND', 'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET',
])

export const authoritativeCodes = new Set([
  'REVIEW_STALE', 'PROMOTION_STALE', 'REVIEW_PROMOTION_CONFLICT', 'REVIEW_REQUEST_CONFLICT',
])

export const resultingStatus = Object.freeze({
  promote: 'Published', approve: 'Needs process', 'request-changes': 'Changes requested',
  'retract-change-request': 'Needs review', reject: 'Rejected',
})

export const errorText = error => error instanceof Error ? error.message : String(error)
export const inlineKey = (id, digest) => [id, digest].join('\u0000')
export const inlineByKey = state => state.reviewCenterView?.inlineByKey ?? {}

export const withInline = (state, key, patch) => ({
  ...state,
  reviewCenterView: {
    ...state.reviewCenterView,
    inlineByKey: { ...inlineByKey(state), [key]: { ...(inlineByKey(state)[key] ?? {}), ...patch } },
  },
})

export const withoutInline = (state, key) => {
  const { [key]: omitted, ...remaining } = inlineByKey(state)
  return { ...state, reviewCenterView: { ...state.reviewCenterView, inlineByKey: remaining } }
}

export const pinQueueArtifact = (state, artifactId) => {
  const pinned = state.reviewCenterView?.transientVisibleArtifactIds ?? []
  const transientVisibleArtifactIds = pinned.includes(artifactId) ? [...pinned] : [...pinned, artifactId]
  return {
    ...state,
    reviewCenterView: { ...state.reviewCenterView, transientVisibleArtifactIds },
  }
}

export const isUnknownOutcome = error => error?.status == null && (
  error?.unknownOutcome === true
  || error?.name === 'AbortError'
  || transportCodes.has(error?.code)
  || /network|timed? ?out|timeout|connection (?:closed|reset)|socket|failed to fetch|fetch failed|load failed/i.test(errorText(error))
)

export const sameBinding = (binding, snapshot) => binding.artifactId === snapshot?.artifact_id
  && binding.digest === snapshot?.digest
  && binding.status === snapshot?.review?.status
  && binding.version === snapshot?.version

const replaceTop = (state, modal) => ({
  ...state, modalStack: [...state.modalStack.slice(0, -1), modal],
})

export const patchTop = (state, values) => replaceTop(state, {
  ...state.modalStack.at(-1), ...values,
})

export const surfaceInline = (state, identity) => {
  if (identity.surface === 'queue') return inlineByKey(state)[inlineKey(identity.artifactId, identity.digest)]
  const modal = state.modalStack.at(-1)
  return modal?.id === 'artifact'
    && modal.artifact?.artifact_id === identity.artifactId
    && modal.artifact?.digest === identity.digest
    ? modal.inlineReview
    : undefined
}

export const patchSurfaceInline = (state, identity, patch) => {
  if (identity.surface === 'queue') return withInline(state, inlineKey(identity.artifactId, identity.digest), patch)
  const modal = state.modalStack.at(-1)
  if (modal?.id !== 'artifact' || modal.artifact?.artifact_id !== identity.artifactId || modal.artifact?.digest !== identity.digest) return state
  return patchTop(state, { inlineReview: { ...(modal.inlineReview ?? {}), ...patch } })
}

export const rebindSurfaceInline = (state, identity, preview, patch) => {
  if (identity.surface === 'queue') {
    const withoutOld = withoutInline(state, inlineKey(identity.artifactId, identity.digest))
    return pinQueueArtifact(withInline(withoutOld, inlineKey(preview.artifact_id, preview.digest), patch), preview.artifact_id)
  }
  return {
    ...state,
    modalStack: state.modalStack.map(modal => modal.id === 'artifact' && modal.artifact?.artifact_id === preview.artifact_id
      ? { ...modal, artifact: preview, inlineReview: patch }
      : modal),
  }
}

export const refreshState = (state, responses, mutationResult) => {
  const [artifacts, reviewCenter, feedback, journey, summary] = responses
  const refreshedArtifact = modal => {
    if (modal.id !== 'artifact') return modal
    const catalog = artifacts.artifacts.find(item => item.artifact_id === modal.artifact.artifact_id) ?? modal.artifact
    const review = mutationResult?.review ?? catalog.review ?? modal.artifact.review
    return { ...modal, artifact: { ...catalog, ...(review ? { status: review.status, review } : {}) } }
  }
  return {
    ...state, artifacts: artifacts.artifacts, modalStack: state.modalStack.map(refreshedArtifact),
    reviewCenter, feedback: feedback.events, journey: journey.events, summary,
    message: 'Review Center refreshed with the durable action result.',
  }
}
