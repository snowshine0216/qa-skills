// The rows behind a Result (requires includeUnits), plus the sessions behind a cost number. Pure.
// settlement (SPEC-scorecard-areview §2): what settled the unit, when the metric names it.
const entry = (u) => ({ rowId: u.rowId, corrected: u.corrected, source: u.source, ...(u.settlement ? { settlement: u.settlement } : {}) })

const suspendedOf = (result) => (result.leftOut ?? []).filter((u) => u.reason?.code === 'SUSPENDED').map(entry)

export const traceOf = (result) => {
  const units = result.units ?? []
  return {
    metricId: result.metricId,
    hits: units.filter((u) => u.hit === true).map(entry),
    misses: units.filter((u) => u.hit === false).map(entry),
    pending: units.filter((u) => u.hit === null).map(entry),
    // Suspended calls (SPEC-scorecard-areview §2), each with the clearance that suspends it.
    ...(suspendedOf(result).length ? { suspended: suspendedOf(result) } : {}),
    // Cost metrics: the sessions whose spend is counted, each with its usage cache-file ref.
    ...(result.sessionUnits ? { sessions: result.sessionUnits } : {}),
  }
}
