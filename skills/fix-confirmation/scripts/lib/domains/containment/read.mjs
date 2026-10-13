import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertJsonValue } from '../../../../../../lib/q4-workflow/evidence/values.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { validateReceipt } from '../confirmation/contract.mjs'

export function absentContainment(status = 'not-read', reason = 'Optional containment was not read') {
  return { fixes: [], receipt: { sourceId: 'optional-fix-tracker', kind: 'fix-tracker', status, presence: 'unknown',
    coverage: reason, omissions: [reason], asOf: null, extractedAt: null, snapshotDigest: digestValue([]) } }
}

function snapshotOf(result) {
  if (result.schema !== 'fc-containment/v1') return result
  if (!result.sourceSnapshot || result.sourceDigest !== digestValue(result.sourceSnapshot)) throw new Error('INTEGRITY_FAILURE')
  return result.sourceSnapshot
}

export async function readContainment(input, source) {
  if (!source) return absentContainment()
  try {
    const supplied = structuredClone(await source.read(structuredClone(input)))
    assertJsonValue(supplied)
    assertSafeContent(supplied)
    const result = snapshotOf(supplied)
    validateReceipt(result.receipt)
    if (!Array.isArray(result.fixes) || result.fixes.some(fix => !fix || typeof fix.id !== 'string' ||
      !fix.resolved || typeof fix.resolved !== 'object' || Array.isArray(fix.resolved)) ||
      result.receipt.snapshotDigest !== digestValue(result.fixes)) throw new Error('INVALID_SOURCE_RECEIPT')
    return result
  }
  catch { return absentContainment('failed', 'Optional containment read failed') }
}
