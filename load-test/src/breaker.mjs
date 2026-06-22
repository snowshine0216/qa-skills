// Pure circuit-breaker evaluation over a window of recent samples.
import { summarize } from './metrics.mjs'

// Returns { tripped, reason }. Needs `minSamples` before it can trip so a small
// burst of early noise can't abort the whole run.
export const evaluateBreaker = (windowSamples, breaker) => {
  if (windowSamples.length < breaker.minSamples) {
    return { tripped: false, reason: null }
  }
  const s = summarize(windowSamples, 1)
  if (s.errorRate > breaker.maxErrorRate) {
    return {
      tripped: true,
      reason: `error rate ${(s.errorRate * 100).toFixed(1)}% > ${(breaker.maxErrorRate * 100).toFixed(0)}%`,
    }
  }
  if (s.latency.p99 > breaker.maxP99Ms) {
    return { tripped: true, reason: `p99 ${Math.round(s.latency.p99)}ms > ${breaker.maxP99Ms}ms` }
  }
  return { tripped: false, reason: null }
}
