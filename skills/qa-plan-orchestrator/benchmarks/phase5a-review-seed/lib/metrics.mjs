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

export async function collectPhase5aMetrics(runDir) {
  const costEvents = await readJsonl(join(runDir, 'cost_events.jsonl'))
  const phaseCosts = costEvents.filter(isPhase5aRecord)
  let tokensTotal = 0
  let cacheRead = 0
  let cacheCreation = 0
  let wallTimeMs = 0
  let measurementComplete = true
  const openStarts = new Map()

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
    if (event.event === 'start' || event.lifecycle === 'start') {
      openStarts.set(event.attempt ?? event.call_id ?? 'default', event.ts || event.timestamp || event.t)
    }
    if (event.event === 'end' || event.lifecycle === 'end') {
      const key = event.attempt ?? event.call_id ?? 'default'
      const start = openStarts.get(key)
      const end = event.ts || event.timestamp || event.t
      if (start != null && end != null) {
        const startMs = Date.parse(start) || Number(start)
        const endMs = Date.parse(end) || Number(end)
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
          wallTimeMs += endMs - startMs
        }
      }
    }
    if (Number.isFinite(event.duration_ms)) wallTimeMs += Number(event.duration_ms)
  }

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
