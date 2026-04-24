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

const CANONICAL_PHASES = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']

function tokenCoverage(stages) {
  if (stages.length === 0) return { full: 0, partial: 0, none: 1 }
  const withTokens = stages.filter(s => s.tokens && s.tokens.total > 0).length
  if (withTokens === stages.length) return { full: 1, partial: 0, none: 0 }
  if (withTokens === 0) return { full: 0, partial: 0, none: 1 }
  return { full: 0, partial: 1, none: 0 }
}

function emptyPhaseEntry() {
  return {
    count: 0,
    pass_rate: null,
    total_duration_ms: 0,
    cost_total: 0,
    token_coverage: { full: 0, partial: 0, none: 0 },
    models: [],
    validator_pass_rate: {},
    guardrail_pass_rate: null,
  }
}

function buildValidatorPassRate(cases) {
  const buckets = new Map()

  for (const c of cases) {
    for (const s of c.stages || []) {
      for (const [index, validator] of (s.evaluation?.validators || []).entries()) {
        const validatorId = validator.id ?? validator.name ?? `validator_${index + 1}`
        if (!buckets.has(validatorId)) buckets.set(validatorId, { passed: 0, total: 0 })
        const bucket = buckets.get(validatorId)
        bucket.total += 1
        if (validator.ok) bucket.passed += 1
      }
    }
  }

  return Object.fromEntries(
    [...buckets.entries()].map(([validatorId, { passed, total }]) => [validatorId, total > 0 ? passed / total : null]),
  )
}

function buildPhaseBreakdown(caseReports) {
  const groups = new Map(CANONICAL_PHASES.map(p => [p, { cases: [], guardPassed: 0, guardTotal: 0 }]))

  for (const c of caseReports) {
    if (!c.phaseId || !groups.has(c.phaseId)) continue
    groups.get(c.phaseId).cases.push(c)
    for (const s of c.stages || []) {
      for (const g of s.guardrails || []) {
        groups.get(c.phaseId).guardTotal++
        if (g.ok) groups.get(c.phaseId).guardPassed++
      }
    }
  }

  return Object.fromEntries(
    [...groups].map(([phaseId, { cases, guardPassed, guardTotal }]) => {
      if (cases.length === 0) return [phaseId, emptyPhaseEntry()]
      const passingCases = cases.filter(c => c.verdict === 'pass').length
      const totalDuration = cases.reduce((a, c) => a + (c.metrics?.total_duration_ms || 0), 0)
      const costTotal = cases.reduce((a, c) => a + (c.metrics?.total_cost_usd || 0), 0)

      const coverage = cases.reduce(
        (acc, c) => {
          const cv = tokenCoverage(c.stages || [])
          return {
            full: acc.full + cv.full,
            partial: acc.partial + cv.partial,
            none: acc.none + cv.none,
          }
        },
        { full: 0, partial: 0, none: 0 },
      )

      const modelSet = new Set()
      for (const c of cases) {
        for (const s of c.stages || []) {
          if (s.model) modelSet.add(s.model)
        }
      }

      return [phaseId, {
        count: cases.length,
        pass_rate: passingCases / cases.length,
        total_duration_ms: totalDuration,
        cost_total: costTotal,
        token_coverage: coverage,
        models: [...modelSet],
        validator_pass_rate: buildValidatorPassRate(cases),
        guardrail_pass_rate: guardTotal > 0 ? guardPassed / guardTotal : null,
      }]
    }),
  )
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
      suite_breakdown: {},
      phase_breakdown: buildPhaseBreakdown([]),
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
    phase_breakdown: buildPhaseBreakdown(caseReports),
  }
}
