import { clearRetainedCorrection, correctRetainedRecord, listRetainedRecords,
  readRetainedRecord } from './record-store.mjs'
import { listTargets, readTarget, saveTarget } from './targets/store.mjs'

export function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > 64 * 1024) reject(Object.assign(new Error('PAYLOAD_TOO_LARGE'), { code: 'PAYLOAD_TOO_LARGE' }))
      else chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
      catch { reject(Object.assign(new Error('INVALID_JSON'), { code: 'INVALID_JSON' })) }
    })
    req.on('error', reject)
  })
}

function errorResponse(error) {
  if (error.code === 'INVALID_RECORD_ID_ENCODING') {
    return { status: 400, body: { error: error.code, retryable: false } }
  }
  if (error.code === 'STALE_REVISION') return { status: 409, body: { error: error.code, current: error.current } }
  if (error.code === 'RECORD_NOT_FOUND') return { status: 404, body: { error: error.code } }
  if (['REASON_REQUIRED', 'VALUE_REQUIRED', 'UNSUPPORTED_VALUE', 'MUTATION_ID_REQUIRED', 'NO_ACTIVE_CORRECTION',
    'INVALID_REASON', 'INVALID_RECORD_ID', 'INVALID_MUTATION_ID', 'INVALID_JSON', 'PAYLOAD_TOO_LARGE',
    'METRIC_ID_REQUIRED', 'TARGET_UNIT_REQUIRED', 'INVALID_EFFECTIVE_DATE', 'INVALID_TARGET_VALUE',
    'INVALID_EXPECTED_REVISION'].includes(error.code)) {
    return { status: 400, body: { error: error.code } }
  }
  if (error.code === 'MUTATION_ID_CONFLICT') return { status: 409, body: { error: error.code } }
  return { status: 503, body: { error: 'SAVE_UNAVAILABLE', retryable: true } }
}

function decodeRecordId(component) {
  try { return decodeURIComponent(component) }
  catch { throw Object.assign(new Error('INVALID_RECORD_ID_ENCODING'), { code: 'INVALID_RECORD_ID_ENCODING' }) }
}

export async function recordHttpResponse(req, url, options) {
  if (url.pathname === '/api/targets') {
    if (req.method === 'GET') {
      try { return { status: 200, body: { targets: listTargets({ dbPath: options.appDbPath, metricId: url.searchParams.get('metricId') || null }) } } }
      catch (error) { return errorResponse(error) }
    }
    if (req.method !== 'POST') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    const origin = req.headers.origin
    if (origin && origin !== `http://${options.authority}`) return { status: 403, body: { error: 'INVALID_ORIGIN' } }
    try { return { status: 200, body: saveTarget({ ...(await readJson(req)), dbPath: options.appDbPath }) } }
    catch (error) { return errorResponse(error) }
  }
  const targetMatch = /^\/api\/targets\/([^/]+)\/([^/]+)$/.exec(url.pathname)
  if (targetMatch && req.method === 'GET') {
    try {
      const target = readTarget({ dbPath: options.appDbPath, metricId: decodeURIComponent(targetMatch[1]), effectiveDate: decodeURIComponent(targetMatch[2]) })
      return target ? { status: 200, body: target } : { status: 404, body: { error: 'TARGET_NOT_FOUND' } }
    } catch (error) { return errorResponse(error) }
  }
  if (url.pathname === '/api/records') {
    if (req.method !== 'GET') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    return { status: 200, body: { records: listRetainedRecords({ dbPath: options.appDbPath }) } }
  }
  const tokenMatch = /^\/api\/record-identities\/v1-([^/]+)(\/corrections)?$/.exec(url.pathname)
  const legacyMatch = /^\/api\/records\/([^/]+)(\/corrections)?$/.exec(url.pathname)
  const match = tokenMatch ?? legacyMatch
  if (!match) return null
  const origin = req.headers.origin
  if (origin && origin !== `http://${options.authority}`) return { status: 403, body: { error: 'INVALID_ORIGIN' } }
  try {
    const recordId = decodeRecordId(match[1])
    if (!match[2] && req.method === 'GET') {
      const record = readRetainedRecord({ dbPath: options.appDbPath, recordId })
      return record ? { status: 200, body: record } : { status: 404, body: { error: 'RECORD_NOT_FOUND' } }
    }
    if (!match[2] || req.method !== 'POST') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    const body = await readJson(req)
    const mutation = { ...body, dbPath: options.appDbPath, recordId, fault: options.recordFault }
    const result = body.action === 'clear' ? clearRetainedCorrection(mutation) :
      body.action === 'correct' ? correctRetainedRecord(mutation) : null
    return result ? { status: 200, body: result } : { status: 400, body: { error: 'INVALID_ACTION' } }
  } catch (error) { return errorResponse(error) }
}
