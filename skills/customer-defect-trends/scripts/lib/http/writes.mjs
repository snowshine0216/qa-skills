import { acceptOverlay } from '../overlay/accept.mjs'
import { handleOverlayReview } from './overlayReview.mjs'
import { hasJsonContentType, isSameOrigin, readJsonBody } from './security.mjs'

const ACCEPT = '/api/overlay/accept'
const REVIEW = '/api/overlay/review'
const DRAFT_DISPATCH = /^\/api\/overlay\/(draft|spawn)(?:\/|$)/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const isPlainOverlay = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function mapAcceptError(error) {
  const message = error?.message ?? ''
  if (error?.code === 'GIST_PII_REJECTED' || message === 'GIST_PII_REJECTED') {
    return { status: 400, error: 'GIST_PII_REJECTED' }
  }
  if (/Trends record not found/.test(message)) {
    return { status: 404, error: 'not_found' }
  }
  if (/rcaGist/.test(message)) return { status: 400, error: 'gist_required' }
  return { status: 400, error: 'invalid' }
}

export function dispatchDraftHalt(request) {
  const url = parseUrl(request)
  return DRAFT_DISPATCH.test(url.pathname) ? { error: 'not_found' } : null
}

export function createOverlayWriteHandlers(options = {}) {
  const {
    outputRoot,
    skillDir,
    readAffectedCustomers,
    jiraAdapter,
    jiraConfig,
  } = options
  return Object.freeze({
    accept: async (body) => {
      if (typeof body?.key !== 'string' || !isPlainOverlay(body.overlay)) {
        return { status: 400, error: 'invalid' }
      }
      try {
        const record = await acceptOverlay({
          outputRoot,
          key: body.key,
          overlay: body.overlay,
          note: typeof body.note === 'string' ? body.note : undefined,
          skillDir,
          readAffectedCustomers,
          jiraAdapter,
          jiraConfig,
        })
        return { status: 200, body: { ok: true, record } }
      } catch (error) {
        return mapAcceptError(error)
      }
    },
    review: async (body) => handleOverlayReview(options, body),
  })
}

async function gateMutation(request) {
  if (!hasJsonContentType(request.headers['content-type'])) {
    return { status: 415, error: 'invalid_content_type' }
  }
  if (!isSameOrigin(request.headers.origin, request.headers.host)) {
    return { status: 403, error: 'invalid_origin' }
  }
  try {
    return { body: await readJsonBody(request) }
  } catch (error) {
    return { status: error.status ?? 400, error: error.error ?? 'invalid_json' }
  }
}

export async function dispatchOverlayWrite(handlers, request) {
  const url = parseUrl(request)
  if (request.method !== 'POST') return null
  if (url.pathname !== ACCEPT && url.pathname !== REVIEW) return null
  const gate = await gateMutation(request)
  if (gate.error) return gate
  if (url.pathname === REVIEW) return handlers.review(gate.body)
  return handlers.accept(gate.body)
}
