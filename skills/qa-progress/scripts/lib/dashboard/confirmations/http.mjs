import { readJson } from '../request-json.mjs'
import { readCalendarEvidence } from '../record-store.mjs'
import { qualifiedPr } from '../pr-measures/retained.mjs'
import { currentFactsDigest } from '../pr-measures/local-confirmation.mjs'
import { listPrConfirmations, savePrConfirmation } from './store.mjs'

// M4: GET lists the dashboard's PR owner answers; POST saves one for a retained merged PR's current facts.
const FIELDS = ['repository', 'number', 'factsDigest', 'value', 'expectedRevision', 'mutationId']
const CLIENT_ERRORS = ['REPOSITORY_REQUIRED', 'INVALID_PR_NUMBER', 'INVALID_FACTS_DIGEST', 'INVALID_PR_ANSWER',
  'INVALID_EXPECTED_REVISION', 'MUTATION_ID_REQUIRED', 'INVALID_JSON', 'PAYLOAD_TOO_LARGE', 'RECORD_ID_REQUIRED']
const fail = (code, extra = {}) => { throw Object.assign(new Error(code), { code, ...extra }) }

function errorResponse(error, reading) {
  if (['STALE_REVISION', 'STALE_FACTS'].includes(error.code)) return { status: 409, body: { error: error.code, current: error.current ?? null } }
  if (error.code === 'MUTATION_ID_CONFLICT') return { status: 409, body: { error: error.code } }
  if (error.code === 'RECORD_NOT_FOUND') return { status: 404, body: { error: error.code } }
  if (CLIENT_ERRORS.includes(error.code)) return { status: 400, body: { error: error.code } }
  return { status: 503, body: { error: reading ? 'CONFIRMATIONS_UNAVAILABLE' : 'SAVE_UNAVAILABLE', retryable: true } }
}

// The facts the owner is confirming must be the ones the calendar binds now (same path as projectPrRange).
function assertCurrentFacts(dbPath, body) {
  if (typeof body.recordId !== 'string' || !body.recordId) fail('RECORD_ID_REQUIRED')
  const { records, sources } = readCalendarEvidence({ dbPath })
  const record = records.find(entry => entry.id === body.recordId && entry.kind === 'pull-request')
  const pr = record ? qualifiedPr(record, sources) : null
  if (!pr?.bound || pr.pr.repository !== body.repository || pr.pr.number !== body.number) fail('RECORD_NOT_FOUND')
  const current = currentFactsDigest(pr.pr)
  if (current !== body.factsDigest) fail('STALE_FACTS', { current: current ? { factsDigest: current } : null })
}

async function save(req, options) {
  const origin = req.headers.origin
  if (origin && origin !== `http://${options.authority}`) return { status: 403, body: { error: 'INVALID_ORIGIN' } }
  const body = await readJson(req)
  const fields = Object.fromEntries(FIELDS.filter(field => Object.hasOwn(body ?? {}, field)).map(field => [field, body[field]]))
  assertCurrentFacts(options.appDbPath, body ?? {})
  return { status: 200, body: savePrConfirmation({ ...fields, dbPath: options.appDbPath, fault: options.confirmationFault }) }
}

export async function confirmationHttpResponse(req, url, options) {
  if (url.pathname !== '/api/pr-confirmations') return null
  try {
    if (req.method === 'GET') return { status: 200, body: { confirmations: listPrConfirmations({ dbPath: options.appDbPath }) } }
    if (req.method !== 'POST') return { status: 405, body: { error: 'METHOD_NOT_ALLOWED' } }
    return await save(req, options)
  } catch (error) { return errorResponse(error, req.method === 'GET') }
}
