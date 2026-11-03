import { readJson } from '../request-json.mjs'
import { listTargets, readTarget, saveTarget } from './store.mjs'

const writableFields = ['metricId', 'unit', 'effectiveDate', 'value', 'reason', 'mutationId', 'expectedRevision']
const clientErrors = ['METRIC_ID_REQUIRED', 'TARGET_UNIT_REQUIRED', 'TARGET_METRIC_UNKNOWN', 'TARGET_UNIT_MISMATCH',
  'INVALID_EFFECTIVE_DATE', 'INVALID_TARGET_VALUE', 'INVALID_EXPECTED_REVISION', 'MUTATION_ID_REQUIRED',
  'REASON_REQUIRED', 'INVALID_JSON', 'PAYLOAD_TOO_LARGE']

function errorResponse(error, reading) {
  if (error.code === 'INVALID_TARGET_ENCODING') return { status: 400, body: { error: error.code, retryable: false } }
  if (error.code === 'STALE_REVISION') return { status: 409, body: { error: error.code, current: error.current } }
  if (error.code === 'MUTATION_ID_CONFLICT') return { status: 409, body: { error: error.code } }
  if (clientErrors.includes(error.code)) return { status: 400, body: { error: error.code } }
  return { status: 503, body: { error: reading ? 'TARGET_UNAVAILABLE' : 'SAVE_UNAVAILABLE', retryable: true } }
}

const pick = body => Object.fromEntries(writableFields.filter(field => Object.hasOwn(body ?? {}, field))
  .map(field => [field, body[field]]))

function decodePathComponent(component) {
  try { return decodeURIComponent(component) }
  catch { throw Object.assign(new Error('INVALID_TARGET_ENCODING'), { code: 'INVALID_TARGET_ENCODING' }) }
}

function listResponse(url, options) {
  const metricId = url.searchParams.get('metricId') || null
  return { status: 200, body: { targets: listTargets({ dbPath: options.appDbPath, metricId }) } }
}

async function saveResponse(req, options) {
  const origin = req.headers.origin
  if (origin && origin !== `http://${options.authority}`) return { status: 403, body: { error: 'INVALID_ORIGIN' } }
  const fields = pick(await readJson(req))
  return { status: 200, body: saveTarget({ ...fields, dbPath: options.appDbPath, fault: options.targetFault }) }
}

function readResponse(match, options) {
  const metricId = decodePathComponent(match[1]), effectiveDate = decodePathComponent(match[2])
  const target = readTarget({ dbPath: options.appDbPath, metricId, effectiveDate })
  return target ? { status: 200, body: target } : { status: 404, body: { error: 'TARGET_NOT_FOUND' } }
}

// Owns every /api/targets route; returns null for paths it does not handle.
export async function targetHttpResponse(req, url, options) {
  const match = /^\/api\/targets\/([^/]+)\/([^/]+)$/.exec(url.pathname)
  if (url.pathname !== '/api/targets' && !(match && req.method === 'GET')) return null
  try {
    if (match) return readResponse(match, options)
    if (req.method === 'GET') return listResponse(url, options)
    if (req.method !== 'POST') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    return await saveResponse(req, options)
  } catch (error) { return errorResponse(error, req.method === 'GET') }
}
