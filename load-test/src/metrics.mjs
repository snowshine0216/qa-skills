// Pure aggregation of load-test request samples.
// A sample is { ms: number, status: number, ok: boolean }.

// Nearest-rank percentile. `values` may be unsorted; this does not mutate it.
export const percentile = (values, p) => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.ceil((p / 100) * sorted.length)
  const index = Math.min(Math.max(rank, 1), sorted.length) - 1
  return sorted[index]
}

const latencyOf = (msValues) => {
  if (msValues.length === 0) {
    return { min: 0, mean: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 }
  }
  // Single-pass min/max/sum — spreading a large array into Math.min/max
  // (Math.min(...arr)) overflows the call stack past ~125k elements.
  let min = Infinity
  let max = -Infinity
  let sum = 0
  for (const v of msValues) {
    if (v < min) min = v
    if (v > max) max = v
    sum += v
  }
  return {
    min,
    mean: sum / msValues.length,
    p50: percentile(msValues, 50),
    p90: percentile(msValues, 90),
    p95: percentile(msValues, 95),
    p99: percentile(msValues, 99),
    max,
  }
}

export const summarize = (samples, wallMs) => {
  const count = samples.length
  const byStatus = samples.reduce((acc, s) => {
    acc[s.status] = (acc[s.status] ?? 0) + 1
    return acc
  }, {})
  const errors = samples.filter((s) => !s.ok).length
  return {
    count,
    wallMs,
    rps: wallMs > 0 ? count / (wallMs / 1000) : 0,
    byStatus,
    errorRate: count > 0 ? errors / count : 0,
    latency: latencyOf(samples.map((s) => s.ms)),
  }
}
