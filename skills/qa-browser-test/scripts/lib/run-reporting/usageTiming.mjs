export function deriveDurationMs(record) {
  const start = Date.parse(record?.started_at ?? '')
  const end = Date.parse(record?.completed_at ?? '')
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return end - start
}

const metaTimingSource = (meta) => (
  typeof meta?.timing_source === 'string' && meta.timing_source.trim()
    ? meta.timing_source.trim()
    : 'legacy_meta_span'
)

export function resolveUsageTiming(result, meta = {}) {
  const executorDuration = deriveDurationMs(result)
  const fallbackDuration = deriveDurationMs(meta)
  if (executorDuration !== null) {
    return { duration_ms: executorDuration, timing_source: 'executor_span' }
  }
  if (fallbackDuration !== null) {
    return { duration_ms: fallbackDuration, timing_source: metaTimingSource(meta) }
  }
  return { duration_ms: 0, timing_source: 'unavailable' }
}
