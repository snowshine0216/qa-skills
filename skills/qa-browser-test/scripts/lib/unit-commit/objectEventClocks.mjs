/** Pure: last parseable timestamp for a unit lifecycle event of `eventKind`. */
function lastEventTimestamp(events, { eventKind, unitId, attempt }) {
  const matching = (Array.isArray(events) ? events : []).filter((event) => (
    event?.kind === eventKind && event.id === unitId && event.attempt === attempt
    && Number.isFinite(Date.parse(String(event.timestamp ?? '')))
  ))
  return matching[matching.length - 1]?.timestamp ?? null
}

/** Pure: the dispatch timestamp for this exact unit generation. */
export function resolveUnitDispatchStartedAt(events, { kind, unitId, attempt }) {
  const eventKind = kind === 'object' ? 'object_start' : 'scenario_start'
  return lastEventTimestamp(events, { eventKind, unitId, attempt })
}

/** Pure: object_start / object_end clocks for the current attempt, else nulls. */
export function objectEventClocks(events, { kind, unitId, attempt }) {
  if (kind !== 'object') return { objectStartAt: null, objectEndAt: null }
  return {
    objectStartAt: lastEventTimestamp(events, { eventKind: 'object_start', unitId, attempt }),
    objectEndAt: lastEventTimestamp(events, { eventKind: 'object_end', unitId, attempt }),
  }
}
