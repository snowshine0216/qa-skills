import { validateReceipt } from './validation.mjs'

export async function readSupplemental(request, source) {
  if (!source) return { receipt: request.sourceReceipt ?? { sourceId: 'manual-supplied', status: 'not-read',
    reason: 'No supplemental source transport requested' }, scope: 'Explicit selected stored/supplied concern only' }
  if (typeof source.read !== 'function') throw new Error('MISSING_DEPENDENCY')
  try {
    const supplied = await source.read(structuredClone(request.concernRef))
    validateReceipt(supplied.receipt)
    if (supplied.concernRef && JSON.stringify(supplied.concernRef) !== JSON.stringify(request.concernRef)) throw new Error('STALE_REVISION')
    return { receipt: structuredClone(supplied.receipt), scope: 'Explicit selected stored/supplied concern only' }
  } catch (error) {
    if (['INVALID_CHECKIN', 'STALE_REVISION'].includes(error.message)) throw error
    return { receipt: { sourceId: 'supplemental-source', status: 'failed', presence: 'unknown', reason: 'SOURCE_READ_FAILED' },
      scope: 'Explicit selected stored/supplied concern only' }
  }
}
export function sourceReceipts(risk, supplemental) {
  const raw = supplemental.receipt
  return [{ sourceId: 'stored-risk-' + risk.id, status: 'complete', coverage: 'Exact selected retained concern/review/progress snapshot',
    asOf: risk.sourceAsOf }, { ...raw, status: raw.status === 'unknown' ? 'partial' : raw.status,
    coverage: raw.coverage ?? supplemental.scope }]
}
