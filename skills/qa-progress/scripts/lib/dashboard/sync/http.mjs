import { readJson } from '../record-http.mjs'
import { readCatalog } from './catalog.mjs'
import { defaultSelection } from './default-selection.mjs'
import { retainedSourceRefs } from './read.mjs'

function failure(error) {
  const code = error.code ?? error.message
  if (['MUTATION_ID_CONFLICT', 'STALE_REVISION', 'ATTEMPT_NOT_TERMINAL', 'NOTHING_TO_RETRY', 'ATTEMPT_IN_PROGRESS'].includes(code)) {
    return { status: 409, body: { error: code, current: error.current } }
  }
  if (code === 'ATTEMPT_NOT_FOUND') return { status: 404, body: { error: code } }
  if (code?.startsWith('INVALID_') || ['PAYLOAD_TOO_LARGE', 'SOURCE_NOT_REGISTERED'].includes(code)) {
    return { status: 400, body: { error: code } }
  }
  const known = ['LOCAL_CATALOG_UNAVAILABLE', 'NO_LOCAL_EVIDENCE'].includes(code)
  return { status: 503, body: { error: known ? code : 'SYNC_SAVE_UNAVAILABLE', retryable: true } }
}

export async function syncHttpResponse(req, url, options) {
  if (!['/api/sync-attempts', '/api/sync-retries', '/api/sync-catalog'].includes(url.pathname)) return null
  if (req.headers.origin && req.headers.origin !== `http://${options.authority}`) {
    return { status: 403, body: { error: 'INVALID_ORIGIN' } }
  }
  try {
    if (url.pathname === '/api/sync-catalog' && req.method === 'GET') {
      const descriptors = options.syncExecutor?.catalog() ?? readCatalog(options.root)
      const retained = options.appDbPath ? retainedSourceRefs(options.appDbPath) : []
      return { status: 200, body: { adapter: 'Registered retained evidence and read-only Jira verification', unavailable: options.syncExecutor?.unavailable() ?? [],
        sources: defaultSelection(descriptors, retained) } }
    }
    if (url.pathname === '/api/sync-attempts' && req.method === 'GET') {
      return { status: 200, body: { attempts: options.syncExecutor.list(), executorErrors: options.syncExecutor.errors() } }
    }
    if (req.method !== 'POST' || url.pathname === '/api/sync-catalog') {
      return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    }
    return { status: 202, body: options.syncExecutor.start(await readJson(req), url.pathname === '/api/sync-retries', { exclusive: true }) }
  } catch (error) { return failure(error) }
}
