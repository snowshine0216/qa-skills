import { validateReceipt } from './contract.mjs'

export async function readSuppliedSource(input, source, recordedAt) {
  const supplied = { sourceId: input.sourceKey, kind: 'supplied', status: 'partial', presence: 'successful-with-results',
    principal: input.actor, permittedScope: input.scope ?? 'unknown', asOf: input.sourceAsOf ?? null,
    extractedAt: recordedAt, coverage: 'Explicit supplied fields only',
    omissions: ['Historical membership and external source completeness not verified'], fieldAuthority: 'Supplied contained facts' }
  if (!source) return { receipt: supplied, materialConflicts: input.materialConflicts ?? [] }
  try {
    const result = await source.read(structuredClone(input))
    return { ...result, receipt: validateReceipt(result.receipt) }
  } catch (error) {
    if (['UNSAFE_CONTENT', 'INVALID_SOURCE_RECEIPT'].includes(error.message)) throw error
    return { receipt: { ...supplied, status: 'failed', presence: 'unknown', error: 'SOURCE_READ_FAILED' }, materialConflicts: [] }
  }
}
