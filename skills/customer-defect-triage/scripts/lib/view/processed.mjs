const MEMBER_KEYS = Object.freeze([
  'accountId', 'firstProcessedAt', 'lastProcessedAt', 'reasons',
  'evidenceRefs', 'rosterPolicyVersion', 'rosterPolicyHash',
])
const REF_KEYS = Object.freeze(['commentId', 'evidenceSha256', 'observedAt'])

const pick = (value, keys) => Object.fromEntries(
  keys.filter((key) => value != null && value[key] !== undefined).map((key) => [key, value[key]]),
)

const cleanRef = (ref) => Object.freeze(pick(ref, REF_KEYS))

const byFirstThenAccount = (left, right) =>
  String(left.firstProcessedAt ?? '').localeCompare(String(right.firstProcessedAt ?? ''))
  || String(left.accountId ?? '').localeCompare(String(right.accountId ?? ''))

export const processorsOf = (row) => Object.freeze(
  (Array.isArray(row?.processedBy) ? row.processedBy : [])
    .map((item) => typeof item === 'string' ? { accountId: item } : item)
    .map((item) => Object.freeze({
      ...pick(item, MEMBER_KEYS),
      reasons: Object.freeze([...(item?.reasons ?? [])]),
      evidenceRefs: Object.freeze((item?.evidenceRefs ?? []).map(cleanRef)),
    }))
    .toSorted(byFirstThenAccount),
)

export const processingKind = (row) => {
  if (processorsOf(row).length > 0) return 'processed'
  return row?.processingEvidenceStatus === 'unresolved' ? 'unresolved' : 'none'
}

export const processingLabel = (row) => {
  if (processingKind(row) === 'processed') return 'QE processing known'
  if (processingKind(row) === 'unresolved') return 'Processing evidence incomplete'
  return 'No rostered QE comment'
}

export const processingAggregate = (rows) => {
  const kinds = (rows ?? []).map(processingKind)
  const processedRows = (rows ?? []).filter((row) => processingKind(row) === 'processed')
  return Object.freeze({
    processed: processedRows.length,
    noProcessingObserved: kinds.filter((kind) => kind === 'none').length,
    unresolved: kinds.filter((kind) => kind === 'unresolved').length,
    multiQe: processedRows.filter((row) => processorsOf(row).length > 1).length,
  })
}
