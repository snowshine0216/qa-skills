// Future plan opportunities (AC36). No opportunity stays waiting; collect never
// rewrites a plan here.
export function recordOpportunities(opportunities = [], { rewritePlans = false } = {}) {
  if (!Array.isArray(opportunities) || opportunities.length === 0) {
    return { opportunities: [{ state: 'waiting', reason: 'no-relevant-future-plan' }], effects: { plansRewritten: 0 } }
  }
  return { opportunities: opportunities.map(item => ({ planId: item.planId, planRevision: item.planRevision,
    scenarioId: item.scenarioId, state: 'recorded', applicability: item.applicability,
    reason: item.reason ?? null })), effects: { plansRewritten: rewritePlans ? opportunities.length : 0 } }
}
