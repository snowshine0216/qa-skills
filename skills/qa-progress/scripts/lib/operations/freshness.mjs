// Freshness is separate from read status and needs explicit configuration;
// there is no universal SLA.
export function freshnessOf(lastSuccessfulAsOf, asOf, configuration) {
  if (!configuration || !Number.isFinite(configuration.maxAgeHours)) return { state: 'unknown', reason: 'no-freshness-configuration' }
  if (!lastSuccessfulAsOf) return { state: 'unknown', reason: 'no-successful-read' }
  const ageHours = (Date.parse(asOf) - Date.parse(lastSuccessfulAsOf)) / 3_600_000
  return { state: ageHours <= configuration.maxAgeHours ? 'fresh' : 'stale', ageHours, maxAgeHours: configuration.maxAgeHours }
}
