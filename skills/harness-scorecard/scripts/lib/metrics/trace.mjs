// The rows behind a Result (requires includeUnits), plus the sessions behind a cost number. Pure.
const entry = (u) => ({ rowId: u.rowId, corrected: u.corrected, source: u.source })

export const traceOf = (result) => {
  const units = result.units ?? []
  return {
    metricId: result.metricId,
    hits: units.filter((u) => u.hit === true).map(entry),
    misses: units.filter((u) => u.hit === false).map(entry),
    pending: units.filter((u) => u.hit === null).map(entry),
    // Cost metrics: the sessions whose spend is counted, each with its usage cache-file ref.
    ...(result.sessionUnits ? { sessions: result.sessionUnits } : {}),
  }
}
