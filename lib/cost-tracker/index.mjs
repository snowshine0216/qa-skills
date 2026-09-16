// Pure: event builders and per-run aggregation for the cost tracker.
// No I/O. Consumed by costTrackerHook (writes events) + reportBuilder (renders).

import { applyEndEvent, applyStartEvent, shouldSkipStageRow, keyOf } from './lifecycle.mjs'
import {
  addUsageOnlyStages,
  buildStageRow,
  buildUsageByKey,
  summarizeStageTotals,
} from './usageRow.mjs'

/**
 * Pure: sum active build time from object_start/object_end event pairs.
 * Pairs by event `id` field (object_name or page id). Unpaired trailing starts are ignored.
 * A duplicate object_start for an already-open id (executor crash+restart re-emits start)
 * closes the prior open segment into the total before reopening — the first attempt is
 * real active time and must not be lost.
 * Returns { total_ms, per_object: { [id]: ms }, anomalies?: { [id]: 'inverted_pair' } }.
 * `anomalies` is omitted when no inverted pairs were seen.
 */
export function sumActiveObjectMs(events) {
  const starts = new Map()
  const perObject = {}
  const inverted = {}
  let totalMs = 0

  // diff >= 0 so legitimately sub-ms / same-ms objects count as 0 (not skipped);
  // negative diffs (clock skew) clamp to 0.
  const accumulate = (id, startTs, endTs) => {
    const diff = new Date(endTs).getTime() - new Date(startTs).getTime()
    if (Number.isFinite(diff) && diff < 0) inverted[id] = 'inverted_pair'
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

  const summed = { total_ms: totalMs, per_object: perObject }
  return Object.keys(inverted).length === 0 ? summed : { ...summed, anomalies: inverted }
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

function compareStageStart(a, b) {
  if (!a.started_at && !b.started_at) return 0
  if (!a.started_at) return 1
  if (!b.started_at) return -1
  return a.started_at.localeCompare(b.started_at)
}

function attachActiveMs(row, events, objectCreationActive) {
  if (row.stage === 'object_creation') {
    return { ...row, active_ms: objectCreationActive.total_ms }
  }
  const hasAgentCompletion = events.some(
    (e) => e.kind === 'agent_complete' && e.stage === row.stage && e.attempt === row.attempt,
  )
  if (!hasAgentCompletion) return row
  const spawnEvents = events.filter((e) => e.stage === row.stage && e.attempt === row.attempt)
  return { ...row, active_ms: sumActiveSpawnMs(spawnEvents).total_ms }
}

function attachStageExtras(row, events, objectCreationActive, phase4aBreakdown) {
  const withActive = attachActiveMs(row, events, objectCreationActive)
  if (phase4aBreakdown && row.stage === 'phase4a') {
    return { ...withActive, subcategory_breakdown: phase4aBreakdown }
  }
  return withActive
}

function indexEvents(events) {
  const byKey = new Map()
  const nonllmMarkers = new Map()
  for (const e of events) {
    const k = keyOf(e.stage, e.attempt || 1)
    const existing = byKey.get(k) || { stage: e.stage, attempt: e.attempt || 1 }
    if (e.kind === 'start') {
      byKey.set(k, applyStartEvent(existing, e))
    } else if (e.kind === 'end') {
      byKey.set(k, applyEndEvent(existing, e))
    } else if (e.kind === 'nonllm') {
      nonllmMarkers.set(k, { stage: e.stage, attempt: e.attempt || 1 })
    } else {
      byKey.set(k, existing)
    }
  }
  return { byKey, nonllmMarkers }
}

export function aggregateEvents({ runId, events = [], usageReports = [], runUsage = null, phase4aBreakdown = null }) {
  const objectCreationActive = sumActiveObjectMs(events)
  const { byKey, nonllmMarkers } = indexEvents(events)
  const usageByKey = buildUsageByKey(usageReports, nonllmMarkers)
  const stagesByKey = addUsageOnlyStages(byKey, usageByKey)

  const stages = [...stagesByKey.values()]
    .filter((stage) => !shouldSkipStageRow(stage))
    .sort(compareStageStart)
    .map((stage) => attachStageExtras(
      buildStageRow(stage, usageByKey.get(keyOf(stage.stage, stage.attempt))),
      events,
      objectCreationActive,
      phase4aBreakdown,
    ))

  return { run_id: runId, stages, run_usage: runUsage, ...summarizeStageTotals(stages, runUsage) }
}
