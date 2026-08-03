const asArray = (value) => (Array.isArray(value) ? value : [])
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const unique = (values) => [...new Set(values)]
const record = (condition, message) => (condition ? [] : [message])
const usageBackfillCodes = new Set(['usage_backfill_read_failed', 'usage_backfill_write_failed'])

const failureCode = (step) => {
  if (usageBackfillCodes.has(step?.outcome_code)) return step.outcome_code
  const prefix = String(step?.sample_reason ?? step?.reason ?? '').match(/^([a-z][a-z0-9_]*):\s/)
  return usageBackfillCodes.has(prefix?.[1]) ? prefix[1] : null
}

export function usageTelemetryViolations(detail, runUsage) {
  const retainedSteps = [
    ...asArray(detail?.errors?.steps_by_path),
    ...asArray(detail?.phases).flatMap((phase) => asArray(phase?.steps)),
  ]
  const failures = retainedSteps.flatMap((step) => {
    const code = step?.status === 'failed' ? failureCode(step) : null
    return code ? [`usage telemetry failed: ${code} (${step.step ?? 'unknown step'})`] : []
  })
  const missingKeys = unique(asArray(runUsage?.missing_keys).filter(nonEmpty))
  return unique([
    ...failures,
    ...record(
      runUsage?.coverage_status === 'complete',
      `run usage coverage is ${runUsage?.coverage_status ?? 'not recorded'}, expected complete`,
    ),
    ...missingKeys.map((key) => `run usage is missing ${key}`),
  ])
}
