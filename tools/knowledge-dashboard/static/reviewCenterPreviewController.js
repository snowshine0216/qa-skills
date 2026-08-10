import {
  errorText, inlineByKey, inlineKey, patchSurfaceInline, surfaceInline, withInline, withoutInline,
} from './reviewCenterInlineState.js'

const createRequestTracker = () => {
  let sequence = 0
  const requests = new Map()
  return Object.freeze({
    next: key => { const request = ++sequence; requests.set(key, request); return request },
    supersede: key => requests.set(key, ++sequence),
    isCurrent: (key, request) => requests.get(key) === request,
  })
}

const loadQueueContent = async (context, id, digest) => {
  const { api, getState, commit, requests } = context
  const key = inlineKey(id, digest)
  const request = requests.next(key)
  commit(withInline(getState(), key, { preview: { phase: 'loading', value: null, error: '', request } }))
  try {
    const preview = await api.preview(id)
    if (!requests.isCurrent(key, request)) return
    if (preview.digest !== digest) {
      const invalidated = withoutInline(getState(), key)
      commit(withInline(invalidated, key, {
        preview: { phase: 'error', value: null, error: 'Preview changed; retry against the latest digest.', request, stale: true },
      }))
      return
    }
    commit(withInline(getState(), key, { preview: { phase: 'ready', value: preview, error: '', request } }))
  } catch (error) {
    if (!requests.isCurrent(key, request)) return
    commit(withInline(getState(), key, { preview: { phase: 'error', value: null, error: errorText(error), request } }))
  }
}

const toggleQueueContent = (context, id, digest) => {
  const { getState, commit, requests } = context
  const key = inlineKey(id, digest)
  const current = inlineByKey(getState())[key]
  if (current?.attempt || current?.message?.retryable === true) return Promise.resolve()
  if (!current?.preview?.phase) return loadQueueContent(context, id, digest)
  requests.supersede(key)
  const { preview, ...preserved } = current
  const state = withoutInline(getState(), key)
  commit(Object.keys(preserved).length ? withInline(state, key, preserved) : state)
  return Promise.resolve()
}

const updateInlineRationale = (context, surface, id, digest, rationale) => {
  const identity = { surface, artifactId: id, digest }
  if (surfaceInline(context.getState(), identity)?.attempt) return
  context.commit(patchSurfaceInline(context.getState(), identity, { rationale, message: undefined }))
}

export const createReviewCenterPreviewController = options => {
  const context = Object.freeze({ ...options, requests: createRequestTracker() })
  return Object.freeze({
    toggleQueueContent: (id, digest) => toggleQueueContent(context, id, digest),
    retryQueueContent: (id, digest) => loadQueueContent(context, id, digest),
    updateInlineRationale: (surface, id, digest, rationale) => updateInlineRationale(context, surface, id, digest, rationale),
  })
}
