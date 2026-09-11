import { keyOf } from './lifecycle.mjs'

export function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

export function calculateDurationMs(startedAt, endedAt) {
  if (!startedAt || !endedAt) return 0

  const diff = new Date(endedAt).getTime() - new Date(startedAt).getTime()
  return Number.isFinite(diff) && diff > 0 ? diff : 0
}

export function effectiveTotal(tokens) {
  if (typeof tokens.total_tokens === 'number') return tokens.total_tokens
  return (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
}

export function mergeTotalsFromRunUsage(tokenTotals, runUsage) {
  if (!runUsage) return tokenTotals

  const tokens = runUsage.tokens || emptyTokens()

  return {
    ...tokenTotals,
    input_tokens: tokens.input || 0,
    output_tokens: tokens.output || 0,
    cache_read_tokens: tokens.cache_read || 0,
    cache_creation_tokens: tokens.cache_creation || 0,
    total_tokens: effectiveTotal(tokens),
  }
}

export function resolveStageTiming(stage, usage) {
  if (stage.started_at && stage.ended_at) {
    return { duration_ms: calculateDurationMs(stage.started_at, stage.ended_at) }
  }
  if (typeof usage?.duration_ms === 'number' && Number.isFinite(usage.duration_ms) && usage.duration_ms >= 0) {
    return {
      duration_ms: usage.duration_ms,
      ...(typeof usage.timing_source === 'string' && usage.timing_source
        ? { timing_source: usage.timing_source }
        : {}),
    }
  }
  return { duration_ms: null, timing_source: 'unavailable' }
}

export function buildStageRow(stage, usage) {
  const timing = resolveStageTiming(stage, usage)
  const row = {
    stage: stage.stage,
    attempt: stage.attempt,
    started_at: stage.started_at || null,
    ended_at: stage.ended_at || null,
    duration_ms: timing.duration_ms,
    tokens: usage?.tokens || emptyTokens(),
    tokens_source: usage?.source || 'not_reported',
    ...(timing.timing_source ? { timing_source: timing.timing_source } : {}),
  }
  return stage.status ? { ...row, status: stage.status, error: stage.error || null } : row
}

export function buildUsageByKey(usageReports, nonllmMarkers) {
  const usageByKey = new Map(
    usageReports.map((usage) => [keyOf(usage.stage, usage.attempt || 1), usage]),
  )
  for (const usage of usageReports.filter(({ stage }) => String(stage).startsWith('phase4a::shard::'))) {
    const attempt = usage.attempt || 1
    const parentKey = keyOf('phase4a', attempt)
    if (!usageByKey.has(parentKey)) {
      usageByKey.set(parentKey, { stage: 'phase4a', attempt, source: 'n/a', tokens: emptyTokens() })
    }
  }
  for (const [k, marker] of nonllmMarkers) {
    if (!usageByKey.has(k)) {
      usageByKey.set(k, { ...marker, source: 'n/a', tokens: emptyTokens() })
    }
  }
  return usageByKey
}

export function summarizeStageTotals(stages, runUsage) {
  const baseTotals = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 0,
    tokens_covered_stages: 0,
    tokens_missing_stages: 0,
  }
  const tokenTotals = stages.reduce((acc, stage) => ({
    ...acc,
    input_tokens: acc.input_tokens + (stage.tokens.input || 0),
    output_tokens: acc.output_tokens + (stage.tokens.output || 0),
    cache_read_tokens: acc.cache_read_tokens + (stage.tokens.cache_read || 0),
    cache_creation_tokens: acc.cache_creation_tokens + (stage.tokens.cache_creation || 0),
    total_tokens: acc.total_tokens + effectiveTotal(stage.tokens),
    tokens_covered_stages: acc.tokens_covered_stages + (stage.tokens_source !== 'not_reported' ? 1 : 0),
    tokens_missing_stages: acc.tokens_missing_stages + (stage.tokens_source === 'not_reported' ? 1 : 0),
  }), baseTotals)
  const totals = mergeTotalsFromRunUsage(tokenTotals, runUsage)
  const started_at = stages[0]?.started_at || null
  const ended_at = stages.reduce(
    (max, stage) => (stage.ended_at && (!max || stage.ended_at > max) ? stage.ended_at : max),
    null,
  )
  const duration_ms = calculateDurationMs(started_at, ended_at)
  return { started_at, ended_at, duration_ms, totals: { ...totals, duration_ms } }
}

export function addUsageOnlyStages(byKey, usageByKey) {
  const next = new Map(byKey)
  for (const [k, usage] of usageByKey) {
    if (!next.has(k) && String(usage.stage).includes('::')) {
      next.set(k, { stage: usage.stage, attempt: usage.attempt || 1 })
    }
  }
  return next
}
