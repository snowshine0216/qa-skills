import { createMutationHandlers, mutationResult } from './mutations.mjs'
import { createReadHandlers } from './reads.mjs'
import { hasJsonContentType, isSameOrigin, readJsonBody, writeError, writeJson } from './security.mjs'
import { serveStatic } from './static.mjs'
import { dispatchNotificationSettings } from './notificationSettings.mjs'

const ISSUE = /^\/api\/issues\/([^/]+)\/(assign|repair-assignment-comment)$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const dispatchRead = async (handlers, request) => {
  const url = parseUrl(request)
  if (request.method !== 'GET') return null
  if (url.pathname === '/health') return handlers.health()
  if (url.pathname === '/api/operators') return handlers.operators()
  if (url.pathname === '/api/triage') return handlers.triage(handlers.parseTriageQuery(url.searchParams))
  if (url.pathname === '/api/summaries') return handlers.summaries()
  if (url.pathname === '/api/summary') {
    return handlers.summary({
      date: url.searchParams.get('date') || undefined,
      quarter: url.searchParams.get('quarter') || undefined,
    })
  }
  if (url.pathname === '/api/journal') return handlers.journal(handlers.parseJournalQuery(url.searchParams))
  return null
}

const requireMutation = async (request) => {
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

const dispatchMutation = async (mutations, request) => {
  const url = parseUrl(request)
  const match = url.pathname.match(ISSUE)
  if (request.method !== 'POST' || !match || !mutations) return null
  const gate = await requireMutation(request)
  if (gate.error) return gate
  const result = match[2] === 'assign'
    ? await mutations.assign(decodeURIComponent(match[1]), gate.body)
    : await mutations.repair(decodeURIComponent(match[1]), gate.body)
  return mutationResult(result)
}

export const handleRequest = async (request, response, options) => {
  const reads = createReadHandlers(options.readProjection, { snapshotStore: options.snapshotStore })
  const mutations = createMutationHandlers(options.assignmentAdapter)
  try {
    const settings = await dispatchNotificationSettings(options.notificationSettingsStore,
      request, parseUrl(request), options.now?.() ?? new Date().toISOString())
    if (settings) return writeJson(response, settings.status, settings.body)
    const read = await dispatchRead(reads, request)
    if (read?.error === 'snapshot_unavailable') return writeJson(response, 404, read)
    if (read?.error === 'not_found') return writeError(response, 404, 'not_found')
    if (read) return writeJson(response, 200, read)
    const write = await dispatchMutation(mutations, request)
    if (write?.error) return writeError(response, write.status, write.error)
    if (write) return writeJson(response, write.status, write.body)
    if (request.method === 'GET' && await serveStatic(parseUrl(request).pathname, response)) return
    return writeError(response, 404, 'not_found')
  } catch {
    return writeError(response, 500, 'internal_error')
  }
}
