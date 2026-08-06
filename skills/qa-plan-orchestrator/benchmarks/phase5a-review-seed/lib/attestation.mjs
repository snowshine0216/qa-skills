/**
 * Cohort attestation for paired experiment digests.
 * Unspecified / missing / diverging identities invalidate pairs and fail verify.
 */

const REQUIRED_DIGEST_KEYS = Object.freeze(['code', 'agent', 'model', 'runtime', 'evaluator'])

export function isAttestedDigestValue(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.toLowerCase() === 'unspecified') return false
  return true
}

export function attestCohortDigests(digests = {}) {
  const failures = []
  for (const key of REQUIRED_DIGEST_KEYS) {
    if (!isAttestedDigestValue(digests[key])) {
      failures.push(`unattested digest: ${key}=${JSON.stringify(digests[key] ?? null)}`)
    }
  }
  return { ok: failures.length === 0, failures }
}

export function digestsDiverge(left, right) {
  if (!left || !right) return true
  return REQUIRED_DIGEST_KEYS.some((key) => left[key] !== right[key])
}

/**
 * Mark executions invalid when cohort digests are unattested or diverge from cohort.
 * @param {Array<object>} executions
 * @param {object} cohortDigests
 */
export function invalidateUnattestedExecutions(executions, cohortDigests) {
  const cohort = attestCohortDigests(cohortDigests)
  return executions.map((execution) => {
    if (execution.invalid) return execution
    const rowDigests = execution.digests || cohortDigests
    const rowAttest = attestCohortDigests(rowDigests)
    if (!cohort.ok || !rowAttest.ok) {
      return {
        ...execution,
        invalid: true,
        invalid_reason: (rowAttest.failures[0] || cohort.failures[0] || 'unattested cohort'),
      }
    }
    if (digestsDiverge(rowDigests, cohortDigests)) {
      return {
        ...execution,
        invalid: true,
        invalid_reason: 'cohort digests diverge across executions',
      }
    }
    return execution
  })
}
