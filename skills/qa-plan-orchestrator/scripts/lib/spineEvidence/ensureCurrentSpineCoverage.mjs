const CURRENT_FIELDS = ['source_manifest_sha256', 'obligations_sha256', 'bindings_sha256', 'spine_sha256', 'decisions_sha256', 'source_review_sha256', 'spine_review_sha256']

function matches(receipt, current) {
  return CURRENT_FIELDS.every((field) => current?.[field] === undefined || receipt?.[field] === current[field])
}

function stale(message) {
  return new Error(`SPINE_COVERAGE_STALE: ${message}`)
}

export async function ensureCurrentSpineCoverage({ strict, phase, receipt, current, reseal }) {
  if (!strict) return receipt ?? null
  if (receipt?.status === 'accepted' && matches(receipt, current)) return receipt
  if (phase === 'clarification' && receipt?.status === 'pending_clarification' && matches(receipt, current)) return receipt
  if (typeof reseal !== 'function') throw stale(`receipt is ${receipt?.status ?? 'missing'} or its dependencies drifted`)
  const next = await reseal({ receipt, current })
  if (next?.status !== 'accepted' || !matches(next, current) || (next.unresolved_obligation_ids ?? []).length) {
    throw stale('reseal did not produce a current accepted receipt')
  }
  return next
}
