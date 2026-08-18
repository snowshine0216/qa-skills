export const CONFIDENCE_THRESHOLD = 0.9
export const LIVE_CONFIDENCE_THRESHOLD = 0.8
export const MINIMUM_LOWER_BOUND = 0.85
export const Z_ONE_SIDED_95 = 1.6448536269514722

const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const sigmoid = (x) => 1 / (1 + Math.exp(-x))

export const applyConfidenceTransform = (rawScore, transform) => {
  if (!finite(rawScore) || transform?.kind !== 'affine_sigmoid') return null
  if (!finite(transform.a) || !finite(transform.b)) return null
  return sigmoid(transform.a * rawScore + transform.b)
}

export const oneSidedPrecisionLowerBound = (correctCount, decidedCount) => {
  if (!decidedCount) return null
  const z = Z_ONE_SIDED_95
  const phat = correctCount / decidedCount
  const z2 = z * z
  const denom = 1 + z2 / decidedCount
  const center = (phat + z2 / (2 * decidedCount)) / denom
  const spread = z * Math.sqrt((phat * (1 - phat) + z2 / (4 * decidedCount)) / decidedCount) / denom
  return Math.min(1, Math.max(0, center - spread))
}

export const anyMatchCorrectness = ({ proposedAccountId, processedBy, processingEvidenceStatus }) => {
  if (processingEvidenceStatus !== 'complete' || !proposedAccountId) return null
  if (!Array.isArray(processedBy) || processedBy.length === 0) return null
  return processedBy.some((row) => (row?.accountId ?? row) === proposedAccountId)
}

export const rate = (numerator, denominator) => ({
  value: denominator ? numerator / denominator : null,
  numerator,
  denominator,
  sampleSize: denominator,
})

export const cohortKey = (row) => `${row?.versionBundleId ?? ''}\0${row?.cohortId ?? ''}`

export const groupBy = (rows, keyOf) => {
  const groups = new Map()
  for (const row of rows ?? []) {
    const key = keyOf(row)
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return [...groups.values()]
}
