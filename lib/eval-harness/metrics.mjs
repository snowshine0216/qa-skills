// metrics.mjs — pure aggregation and scoring functions.
//
// Key fix for limitation "first-pass quality invisible": `qualityScore` and
// `firstPassQuality` are exported as top-line metrics so rescued round-3 runs
// never look equivalent to clean round-1 passes in a dashboard headline.

const SCORE_WEIGHTS = { clean: 1.0, rescue: 0.5, exhausted: 0.0 }

function isRetryable(s) {
  return s.retryable !== false
}

export function firstPassQuality(stages) {
  const retryable = stages.filter(isRetryable)
  if (retryable.length === 0) return null
  const round1 = retryable.filter(s => s.round === 1 && s.ok).length
  return round1 / retryable.length
}

export function qualityScore(stages) {
  const retryable = stages.filter(isRetryable)
  if (retryable.length === 0) return null
  const total = retryable.reduce((acc, s) => {
    if (s.ok && s.round === 1) return acc + SCORE_WEIGHTS.clean
    if (s.ok && s.round > 1) return acc + SCORE_WEIGHTS.rescue
    return acc + SCORE_WEIGHTS.exhausted
  }, 0)
  return total / retryable.length
}

export function passAtK(trialOutcomes) {
  return trialOutcomes.some(Boolean) ? 1 : 0
}

export function passCaretK(trialOutcomes) {
  if (trialOutcomes.length === 0) return 0
  return trialOutcomes.every(Boolean) ? 1 : 0
}

export function percentile(values, p) {
  if (!values || values.length === 0) return null
  if (values.length === 1) return values[0]
  const sorted = [...values].sort((a, b) => a - b)
  const rank = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(rank)
  const hi = Math.ceil(rank)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo)
}

function sumTokens(stages) {
  const base = { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 }
  return stages.reduce((acc, s) => {
    const t = s.tokens || {}
    return {
      input: acc.input + (t.input || 0),
      output: acc.output + (t.output || 0),
      total: acc.total + (t.total || 0),
      cache_read: acc.cache_read + (t.cache_read || 0),
      cache_creation: acc.cache_creation + (t.cache_creation || 0),
    }
  }, base)
}

export function aggregateCaseMetrics(stages) {
  const fpq = firstPassQuality(stages)
  const qs = qualityScore(stages)
  const total_duration_ms = stages.reduce((a, s) => a + (s.durationMs || 0), 0)
  const total_tokens = sumTokens(stages)
  const judgeOveralls = stages.map(s => s.judge?.overall).filter(v => typeof v === 'number' && Number.isFinite(v))
  const overall_judge = judgeOveralls.length > 0
    ? judgeOveralls.reduce((a, b) => a + b, 0) / judgeOveralls.length
    : null
  return {
    first_pass_quality: fpq,
    quality_score: qs,
    overall_judge,
    total_cost_usd: stages.reduce((a, s) => a + (s.cost_usd || 0), 0),
    total_duration_ms,
    total_tokens,
  }
}

function mean(values) {
  const filtered = values.filter(v => v !== null && v !== undefined && Number.isFinite(v))
  if (filtered.length === 0) return null
  return filtered.reduce((a, b) => a + b, 0) / filtered.length
}

export function aggregateBatchMetrics(caseReports) {
  if (caseReports.length === 0) {
    return {
      pass_rate: 0,
      first_pass_quality_mean: null,
      quality_score_mean: null,
      overall_judge: null,
      rescued_count: 0,
      exhausted_count: 0,
      unexpected_count: 0,
      cost_mean: null,
      p95_latency_ms: null,
      judge_mean_by_dimension: {},
    }
  }
  const passes = caseReports.filter(c => c.verdict === 'pass').length
  const fpqs = caseReports.map(c => c.metrics?.first_pass_quality)
  const qss = caseReports.map(c => c.metrics?.quality_score)
  const overallJudges = caseReports.map(c => c.metrics?.overall_judge)
  const durations = caseReports.map(c => c.metrics?.total_duration_ms || 0)
  const costs = caseReports.map(c => c.metrics?.total_cost_usd || 0)

  // Rescued / exhausted counts come from stage-level data.
  const { rescued, exhausted } = caseReports
    .flatMap(c => c.stages || [])
    .reduce(
      (acc, s) => ({
        rescued: acc.rescued + (s.ok && s.round > 1 ? 1 : 0),
        exhausted: acc.exhausted + (!s.ok && (s.exhausted || s.round >= (s.maxRounds || Infinity)) ? 1 : 0),
      }),
      { rescued: 0, exhausted: 0 },
    )

  // Judge mean by dimension — walk every stage.judge.scores and aggregate.
  const dimBuckets = new Map()
  for (const c of caseReports) {
    for (const s of c.stages || []) {
      const scores = s.judge?.scores || {}
      for (const [dim, val] of Object.entries(scores)) {
        if (typeof val !== 'number') continue // 'unknown' and non-numeric skipped
        if (!dimBuckets.has(dim)) dimBuckets.set(dim, [])
        dimBuckets.get(dim).push(val)
      }
    }
  }
  const judge_mean_by_dimension = Object.fromEntries(
    [...dimBuckets].map(([dim, vals]) => [dim, mean(vals)]),
  )

  const unexpected_count = caseReports.filter(
    (c) => c.regression_match === false,
  ).length

  // Per-suite pass rate breakdown
  const suiteGroups = new Map()
  for (const c of caseReports) {
    if (c.suite === undefined) continue
    if (!suiteGroups.has(c.suite)) suiteGroups.set(c.suite, [])
    suiteGroups.get(c.suite).push(c)
  }
  const suite_breakdown = Object.fromEntries(
    [...suiteGroups].map(([suite, suiteCases]) => [suite, {
      count: suiteCases.length,
      pass_rate: suiteCases.filter((c) => c.verdict === 'pass').length / suiteCases.length,
    }]),
  )

  return {
    pass_rate: passes / caseReports.length,
    first_pass_quality_mean: mean(fpqs),
    quality_score_mean: mean(qss),
    overall_judge: mean(overallJudges),
    rescued_count: rescued,
    exhausted_count: exhausted,
    unexpected_count,
    cost_mean: mean(costs),
    p95_latency_ms: percentile(durations, 95),
    judge_mean_by_dimension,
    suite_breakdown,
  }
}
