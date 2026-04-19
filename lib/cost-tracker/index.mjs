// Pure: event builders and per-run aggregation for the cost tracker.
// No I/O. Consumed by costTrackerHook (writes events) + reportBuilder (renders).

export function buildStartEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'start', stage, attempt, timestamp }
}

export function buildEndEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'end', stage, attempt, timestamp }
}

function keyOf(stage, attempt) {
  return `${stage}::${attempt}`
}

export function aggregateEvents({ runId, events = [], usageReports = [] }) {
  const byKey = new Map()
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
      byKey.set(k, earlier ? { ...existing, ended_at: e.timestamp } : existing)
    } else {
      byKey.set(k, existing)
    }
  }

  const usageByKey = new Map(
    usageReports.map(u => [keyOf(u.stage, u.attempt || 1), u])
  )

  // Include usage-only stages (sub-agents whose events were recorded under a
  // parent phase key) so their tokens are not silently dropped from the report.
  for (const [k, u] of usageByKey) {
    if (!byKey.has(k)) byKey.set(k, { stage: u.stage, attempt: u.attempt || 1 })
  }

  const stages = [...byKey.values()]
    .sort((a, b) => {
      if (!a.started_at && !b.started_at) return 0
      if (!a.started_at) return 1
      if (!b.started_at) return -1
      return a.started_at.localeCompare(b.started_at)
    })
    .map(s => {
      const duration_ms = s.started_at && s.ended_at
        ? new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()
        : 0
      const usage = usageByKey.get(keyOf(s.stage, s.attempt))
      return {
        stage: s.stage,
        attempt: s.attempt,
        started_at: s.started_at || null,
        ended_at: s.ended_at || null,
        duration_ms,
        tokens: usage?.tokens || { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
        tokens_source: usage?.source || 'not_reported',
      }
    })

  function effectiveTotal(tokens) {
    if (typeof tokens.total_tokens === 'number') return tokens.total_tokens
    return (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
  }

  const baseTotals = {
    input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
    total_tokens: 0,
    tokens_covered_stages: 0, tokens_missing_stages: 0,
  }
  const tokenTotals = stages.reduce((acc, s) => ({
    ...acc,
    input_tokens: acc.input_tokens + (s.tokens.input || 0),
    output_tokens: acc.output_tokens + (s.tokens.output || 0),
    cache_read_tokens: acc.cache_read_tokens + (s.tokens.cache_read || 0),
    cache_creation_tokens: acc.cache_creation_tokens + (s.tokens.cache_creation || 0),
    total_tokens: acc.total_tokens + effectiveTotal(s.tokens),
    tokens_covered_stages: acc.tokens_covered_stages + (s.tokens_source === 'not_reported' ? 0 : 1),
    tokens_missing_stages: acc.tokens_missing_stages + (s.tokens_source === 'not_reported' ? 1 : 0),
  }), baseTotals)

  const started_at = stages[0]?.started_at || null
  const ended_at = stages.reduce(
    (max, s) => (s.ended_at && (!max || s.ended_at > max) ? s.ended_at : max),
    null,
  )
  const duration_ms = started_at && ended_at
    ? new Date(ended_at).getTime() - new Date(started_at).getTime()
    : 0

  return {
    run_id: runId,
    started_at, ended_at, duration_ms,
    stages,
    totals: { ...tokenTotals, duration_ms },
  }
}
