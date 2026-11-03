const supported = {
  id: 'rtt', name: 'RTT verification', metricId: 'rtt-outcomes',
  metric: 'Latest verification per issue in the selected range', unit: 'qualifying issues in selected range', status: 'supported',
}

export const declaredAreas = Object.freeze([
  supported,
  { id: 'script-fix', name: 'Script outcomes', unit: 'job/build/TC outcomes', metricId: 'script-outcomes', status: 'supported' },
  { id: 'rca', name: 'RCA', unit: 'recorded stage events', status: 'supported', metricId: 'rca-stages' },
  { id: 'feature-testing', name: 'Feature testing', unit: 'handled TCs / execution runs', metricId: 'feature-execution', status: 'supported' },
])

// The one declared target-metric catalog: metricId -> unit, derived from the declared areas.
export const targetMetricCatalog = Object.freeze(Object.fromEntries(
  declaredAreas.map(area => [area.metricId, area.unit])))

export function declaredTargetUnit(metricId) {
  return Object.hasOwn(targetMetricCatalog, metricId) ? targetMetricCatalog[metricId] : null
}
