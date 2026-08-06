/**
 * Collect phase5a cost metrics from a completed experiment run directory.
 * tokens_total = sum(input+output); cache is diagnostic only.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cacheDiagnosticsFromUsage, tokensTotalFromUsage } from './comparison.mjs'

async function readJsonl(path) {
  try {
    const text = await readFile(path, 'utf8')
    return text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
  } catch {
    return []
  }
}

function isPhase5aRecord(record) {
  const phase = String(record.phase_id || record.phase || record.stage || '')
  return phase === 'phase5a' || phase === 'phase_5a_review_refactor'
}

function attemptKey(event) {
  return event.attempt ?? event.call_id ?? 'default'
}

function parseTs(value) {
  if (value == null) return null
  const ms = Date.parse(value) || Number(value)
  return Number.isFinite(ms) ? ms : null
}

/** Prefer start/end elapsed time; fall back to duration_ms. Never sum both. */
function wallTimeFromAttempts(phaseCosts) {
  const openStarts = new Map()
  const byKey = new Map()

  for (const event of phaseCosts) {
    const key = attemptKey(event)
    const row = byKey.get(key) || {}
    if (event.event === 'start' || event.lifecycle === 'start') {
      openStarts.set(key, event.ts || event.timestamp || event.t)
    }
    if (event.event === 'end' || event.lifecycle === 'end') {
      const start = openStarts.get(key)
      const end = event.ts || event.timestamp || event.t
      const startMs = parseTs(start)
      const endMs = parseTs(end)
      if (startMs != null && endMs != null && endMs >= startMs) {
        row.startEndMs = endMs - startMs
      }
    }
    if (Number.isFinite(event.duration_ms)) {
      row.durationMs = Number(event.duration_ms)
    }
    byKey.set(key, row)
  }

  let wallTimeMs = 0
  for (const row of byKey.values()) {
    if (Number.isFinite(row.startEndMs)) wallTimeMs += row.startEndMs
    else if (Number.isFinite(row.durationMs)) wallTimeMs += row.durationMs
  }
  return wallTimeMs
}

export async function collectPhase5aMetrics(runDir) {
  const costEvents = await readJsonl(join(runDir, 'cost_events.jsonl'))
  const phaseCosts = costEvents.filter(isPhase5aRecord)
  let tokensTotal = 0
  let cacheRead = 0
  let cacheCreation = 0
  let measurementComplete = true

  for (const event of phaseCosts) {
    if (event.kind === 'llm' || event.type === 'llm_usage' || event.usage) {
      const usage = event.usage || {
        input: event.input_tokens ?? event.tokens_input,
        output: event.output_tokens ?? event.tokens_output,
        cache_read: event.cache_read_tokens ?? event.cache_read,
        cache_creation: event.cache_creation_tokens ?? event.cache_creation,
      }
      try {
        tokensTotal += tokensTotalFromUsage(usage)
        const cache = cacheDiagnosticsFromUsage(usage)
        cacheRead += cache.cache_read
        cacheCreation += cache.cache_creation
      } catch {
        measurementComplete = false
      }
    }
  }
  const wallTimeMs = wallTimeFromAttempts(phaseCosts)

  let haltReason = null
  try {
    const halt = await readFile(join(runDir, 'halt_phase5a.md'), 'utf8')
    if (/validation-failed/i.test(halt)) haltReason = 'validation-failed'
    else if (halt.trim()) haltReason = 'halt'
  } catch { /* no halt */ }

  return {
    tokens_total: tokensTotal,
    wall_time_ms: wallTimeMs,
    token_measurement_complete: measurementComplete && phaseCosts.length > 0,
    cache: { cache_read: cacheRead, cache_creation: cacheCreation },
    halt_reason: haltReason,
  }
}
