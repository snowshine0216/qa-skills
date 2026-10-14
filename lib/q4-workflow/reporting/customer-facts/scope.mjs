import { requireReport } from '../shared/contract.mjs'

export function declaredScope(metric, goal) {
  return { populationId: metric.populationId, populationRule: goal.population.rule,
    qualification: metric.supportStatus ?? 'source-declared', quarter: { state: 'unknown',
      reason: 'Goal inventory populationId identifies its declared population; customer-cohorts/v1 has no authoritative declaration-population-to-quarter link' } }
}
export function validateDeclaredScopeClaims(text, scopes = []) {
  if (!scopes.some(scope => scope.quarter.state === 'unknown')) return
  const claims = text.matchAll(/\bindependently[- ]verified (?:customer )?metric (?:population|quarter|scope)\b/gi)
  requireReport([...claims].every(match => /\b(?:no|not|never)\s+$/.test(text.slice(0, match.index).toLowerCase())), 'INVALID_CUSTOMER_SCOPE_CLAIM')
}
