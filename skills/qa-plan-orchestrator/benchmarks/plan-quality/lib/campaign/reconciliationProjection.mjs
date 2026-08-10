const clone = value => structuredClone(value)
const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right)

const dispositionFor = ({ exact, semantic_receipts }) => {
  if (exact?.status === 'covered') return 'covered_exact'
  if (exact?.kind === 'generated') return exact?.status === 'missing' ? 'missing' : 'invalid'
  const verdicts = semantic_receipts.map(receipt => receipt?.verdict)
  if (verdicts.length !== 2) return 'invalid'
  if (verdicts.every(verdict => verdict === 'covered')) return 'covered_semantic'
  if (verdicts.every(verdict => verdict === 'missing')) return 'missing'
  return verdicts.every(verdict => ['covered', 'missing'].includes(verdict)) ? 'needs_human_review' : 'invalid'
}

const evidenceFor = exact => exact?.answer_coordinate ?? exact?.generated_coordinate ?? null

export const receiptFromSnapshot = ({ snapshot, id }) => snapshot ? {
  ...clone(snapshot.receipt), verdict: snapshot.results?.verdicts?.[id], receipt: clone(snapshot.receipt),
} : null

export const deriveReconciliationProjection = ({ identity, exact, semantic_receipts = [] } = {}) => ({
  id: exact?.id,
  kind: exact?.kind,
  identity: clone(identity),
  priority: exact?.priority,
  post_cutoff: exact?.post_cutoff === true,
  unsupported: exact?.unsupported === true,
  generated_coordinate: clone(exact?.generated_coordinate ?? null),
  answer_coordinate: clone(exact?.answer_coordinate ?? null),
  support_coordinates: clone(exact?.support_coordinates ?? []),
  support_refs: clone(exact?.support_refs ?? []),
  evidence_artifact: clone(evidenceFor(exact)),
  exact: clone(exact),
  semantic_receipts: clone(semantic_receipts),
  disposition: dispositionFor({ exact, semantic_receipts }),
})

const fields = Object.freeze([
  'id', 'kind', 'identity', 'priority', 'post_cutoff', 'unsupported',
  'generated_coordinate', 'answer_coordinate', 'support_coordinates', 'support_refs',
  'evidence_artifact', 'exact', 'semantic_receipts', 'disposition',
])

export const matchesReconciliationProjection = ({ actual, expected } = {}) => {
  const keys = Object.keys(actual ?? {})
  return keys.length === fields.length && keys.every(key => fields.includes(key)) && fields.every(field => Object.hasOwn(actual ?? {}, field) && sameJson(actual[field], expected?.[field]))
}

export const reportReconciliationProjection = row => Object.freeze(Object.fromEntries(fields.map(field => [field, clone(row?.[field])])))
