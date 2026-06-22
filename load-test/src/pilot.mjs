// Pure helpers for the pilot capacity probe: build step-up stages and find the
// knee (highest concurrency that stays within the error budget).

export const planPilotStages = (levels, holdSec) =>
  levels.map((c) => ({ name: `pilot-c${c}`, concurrency: c, durationSec: holdSec }))

// Returns the per-stage entry with the highest concurrency whose error rate is
// within `maxErrorRate` and that actually ran requests; null if none qualify.
export const findKnee = (perStage, maxErrorRate) => {
  const passing = perStage.filter((s) => s.count > 0 && s.summary.errorRate <= maxErrorRate)
  if (passing.length === 0) return null
  return passing.reduce((best, s) => (s.concurrency > best.concurrency ? s : best))
}
