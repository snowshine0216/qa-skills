// Pure: event builders and per-run aggregation for the cost tracker.
// No I/O. Consumed by costTrackerHook (writes events) + reportBuilder (renders).

import { shouldSkipStageRow, keyOf } from './lifecycle.mjs'

/**
 * Pure: sum active build time from object_start/object_end event pairs.
 * Pairs by event `id` field (object_name or page id). Unpaired trailing starts are ignored.
 * A duplicate object_start for an already-open id (executor crash+restart re-emits start)
 * closes the prior open segment into the total before reopening — the first attempt is
 * real active time and must not be lost.
 * Returns { total_ms, per_object: { [id]: ms } }.
 */
export function sumActiveObjectMs(events) {
  const starts = new Map()
  const perObject = {}
  let totalMs = 0

  // diff >= 0 so legitimately sub-ms / same-ms objects count as 0 (not skipped);
  // negative diffs (clock skew) clamp to 0.
  const accumulate = (id, startTs, endTs) => {
    const diff = new Date(endTs).getTime() - new Date(startTs).getTime()
    const ms = Number.isFinite(diff) && diff >= 0 ? diff : 0
    perObject[id] = (perObject[id] || 0) + ms
    totalMs += ms
  }

  for (const e of events) {
    if (e.kind === 'object_start' && e.id !== undefined && e.id !== null) {
      const openTs = starts.get(e.id)
      if (openTs !== undefined) accumulate(e.id, openTs, e.timestamp)
      starts.set(e.id, e.timestamp)
    } else if (e.kind === 'object_end' && e.id !== undefined && e.id !== null) {
      const startTs = starts.get(e.id)
      if (startTs !== undefined) {
        accumulate(e.id, startTs, e.timestamp)
        starts.delete(e.id)
      }
    }
  }

  return { total_ms: totalMs, per_object: perObject }
}

/**
 * Pure: sum active agent time from spawn/agent_complete event pairs — the
 * single-spawn-stage counterpart to sumActiveObjectMs's per-object pairing
 * (Phase 4c / B2). A stage like dependency_classification dispatches exactly
 * one agent per attempt, so (stage, attempt) — not an object id — is the
 * natural pairing key. `spawn` is the existing dispatch marker every
 * subagent-driven stage already emits; `agent_complete` is new, appended once
 * the stage handler observes the subagent's output on a later resume. Pairing
 * this way (not stage start/end) is the whole point: a stage's own start/end
 * span resume-to-resume wall clock and include operator idle by construction,
 * while spawn→agent_complete brackets only the agent's real working window.
 * Returns { total_ms, per_key: { "<stage>::<attempt>": ms } }.
 */
export function sumActiveSpawnMs(events) {
  const starts = new Map()
  const perKey = {}
  let totalMs = 0
  const keyOf = (e) => `${e.stage}::${e.attempt}`

  const accumulate = (key, startTs, endTs) => {
    const diff = new Date(endTs).getTime() - new Date(startTs).getTime()
    const ms = Number.isFinite(diff) && diff >= 0 ? diff : 0
    perKey[key] = (perKey[key] || 0) + ms
    totalMs += ms
  }

  for (const e of events) {
    if (e.kind === 'spawn') {
      const key = keyOf(e)
      const openTs = starts.get(key)
      if (openTs === undefined || e.timestamp < openTs) starts.set(key, e.timestamp)
    } else if (e.kind === 'agent_complete') {
      const key = keyOf(e)
      const startTs = starts.get(key)
      if (startTs !== undefined) {
        accumulate(key, startTs, e.timestamp)
        starts.delete(key)
      }
    }
  }

  return { total_ms: totalMs, per_key: perKey }
}

export function buildStartEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'start', stage, attempt, timestamp }
}

export function buildEndEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'end', stage, attempt, timestamp }
}

function emptyTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_creation: 0 }
}

function calculateDurationMs(startedAt, endedAt) {
  if (!startedAt || !endedAt) return 0

  const diff = new Date(endedAt).getTime() - new Date(startedAt).getTime()
  return Number.isFinite(diff) && diff > 0 ? diff : 0
}

function effectiveTotal(tokens) {
  if (typeof tokens.total_tokens === 'number') return tokens.total_tokens
  return (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
}

function mergeTotalsFromRunUsage(tokenTotals, runUsage) {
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

export function aggregateEvents({ runId, events = [], usageReports = [], runUsage = null, phase4aBreakdown = null }) {
  // Pre-compute active build time for object_creation from object_start/object_end pairs.
  const objectCreationActive = sumActiveObjectMs(events)
  const byKey = new Map()
  const nonllmMarkers = new Map()
  for (const e of events) {
    const k = keyOf(e.stage, e.attempt || 1)
    const existing = byKey.get(k) || { stage: e.stage, attempt: e.attempt || 1 }
    if (e.kind === 'start') {
      const earlier = !existing.started_at || e.timestamp < existing.started_at
      byKey.set(k, earlier ? { ...existing, started_at: e.timestamp } : existing)
    } else if (e.kind === 'end') {
      // Keep the FIRST (earliest) end event: resume scenarios append duplicate ends,
      // but the original completion timestamp is the authoritative one.
      const earlier = !existing.ended_at || e.timestamp < existing.ended_at
      const next = {
        ...existing,
        ended_at: e.timestamp,
        lifecycle: e.lifecycle || existing.lifecycle,
        status: e.status || existing.status,
        error: e.error || existing.error,
      }
      byKey.set(k, earlier ? next : existing)
    } else if (e.kind === 'nonllm') {
      nonllmMarkers.set(k, { stage: e.stage, attempt: e.attempt || 1 })
    } else {
      byKey.set(k, existing)
    }
  }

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

  // Inject synthetic n/a usage for non-LLM phases that emitted a 'nonllm' event
  // and have no real usage report. Keeps tokens_source from defaulting to 'not_reported'.
  for (const [k, marker] of nonllmMarkers) {
    if (!usageByKey.has(k)) {
      usageByKey.set(k, { ...marker, source: 'n/a', tokens: emptyTokens() })
    }
  }

  for (const [k, usage] of usageByKey) {
    // Include usage-only stages (sub-agents whose events were recorded under a
    // parent phase key) so their tokens are not silently dropped from the report.
    if (!byKey.has(k)) byKey.set(k, { stage: usage.stage, attempt: usage.attempt || 1 })
  }

  const stages = [...byKey.values()]
    .filter((stage) => !shouldSkipStageRow(stage))
    .sort((a, b) => {
      if (!a.started_at && !b.started_at) return 0
      if (!a.started_at) return 1
      if (!b.started_at) return -1
      return a.started_at.localeCompare(b.started_at)
    })
    .map((stage) => {
      const duration_ms = calculateDurationMs(stage.started_at, stage.ended_at)
      const usage = usageByKey.get(keyOf(stage.stage, stage.attempt))
      const row = {
        stage: stage.stage,
        attempt: stage.attempt,
        started_at: stage.started_at || null,
        ended_at: stage.ended_at || null,
        duration_ms,
        tokens: usage?.tokens || emptyTokens(),
        tokens_source: usage?.source || 'not_reported',
      }
      const withStatus = stage.status ? { ...row, status: stage.status, error: stage.error || null } : row
      // Phase 4c (B2 / item 3): object_creation keeps its existing whole-run active_ms
      // (its per-object pairing already spans every attempt). Any OTHER stage that
      // recorded its own spawn/agent_complete pair for this exact (stage, attempt) gets
      // active_ms too — generalizing span-vs-active beyond object_creation without
      // touching object_creation's own established behavior.
      const hasAgentCompletion = events.some((e) => e.kind === 'agent_complete' && e.stage === stage.stage && e.attempt === stage.attempt)
      const withActive = stage.stage === 'object_creation'
        ? { ...withStatus, active_ms: objectCreationActive.total_ms }
        : hasAgentCompletion
          ? { ...withStatus, active_ms: sumActiveSpawnMs(events.filter((e) => e.stage === stage.stage && e.attempt === stage.attempt)).total_ms }
          : withStatus
      if (phase4aBreakdown && stage.stage === 'phase4a') {
        return { ...withActive, subcategory_breakdown: phase4aBreakdown }
      }
      return withActive
    })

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
    // tokens_source values: 'block' | 'estimated' | 'n/a' (non-LLM phase) | 'not_reported' (missing)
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

  return {
    run_id: runId,
    started_at,
    ended_at,
    duration_ms,
    stages,
    run_usage: runUsage,
    totals: { ...totals, duration_ms },
  }
}
