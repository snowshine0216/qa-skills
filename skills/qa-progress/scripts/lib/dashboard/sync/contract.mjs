import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { calendarRange } from '../calendar/dates.mjs'
import { isLosslessTextIdentity } from '../record-identity.mjs'
import { sha256 } from '../source.mjs'

export function syncError(code, extra = {}) {
  return Object.assign(new Error(code), { code, ...extra })
}

export function identity(value, name) {
  if (typeof value !== 'string' || !value.trim() || !isLosslessTextIdentity(value)) {
    throw syncError(`INVALID_${name}`)
  }
  return value
}

export const digest = value => sha256(canonicalJson(value))
export const sourceKey = id => canonicalJson(['local', identity(id, 'SOURCE_ID')])
export const terminal = state => !['queued', 'running'].includes(state)
export const retryable = run => ['failed', 'partial', 'interrupted'].includes(run.state)

export function primaryRequest(body) {
  const allowed = ['mutationId', 'syncStart', 'syncEnd', 'sourceIds', 'backfill']
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).some(key => !allowed.includes(key))) throw syncError('INVALID_SYNC_REQUEST')
  identity(body.mutationId, 'MUTATION_ID')
  if (body.backfill != null && typeof body.backfill !== 'boolean') throw syncError('INVALID_SYNC_REQUEST')
  if (body.sourceIds != null && (!Array.isArray(body.sourceIds) || !body.sourceIds.length ||
    new Set(body.sourceIds).size !== body.sourceIds.length)) throw syncError('INVALID_SOURCE_IDS')
  const sourceIds = body.sourceIds?.map(id => identity(id, 'SOURCE_ID')).sort()
  let window
  try { window = calendarRange(body.syncStart, body.syncEnd) }
  catch { throw syncError('INVALID_SYNC_RANGE') }
  return { mutationId: body.mutationId, syncStart: body.syncStart, syncEnd: body.syncEnd,
    ...(sourceIds ? { sourceIds } : {}), ...(body.backfill ? { backfill: true } : {}), window }
}

export function retryRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).some(key => !['mutationId', 'parentAttemptId', 'expectedRevision'].includes(key))) {
    throw syncError('INVALID_SYNC_REQUEST')
  }
  identity(body.mutationId, 'MUTATION_ID')
  identity(body.parentAttemptId, 'ATTEMPT_ID')
  if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1) throw syncError('INVALID_REVISION')
  return { ...body }
}

export function aggregate(runs) {
  if (runs.some(run => !terminal(run.state))) return 'running'
  if (runs.every(run => run.state === 'succeeded')) return 'succeeded'
  if (runs.some(run => ['succeeded', 'partial'].includes(run.state))) return 'partial'
  if (runs.some(run => run.state === 'interrupted')) return 'interrupted'
  return runs.every(run => run.state === 'superseded') ? 'superseded' : 'failed'
}
