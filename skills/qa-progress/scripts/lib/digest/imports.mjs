// Passthrough validators for owning goal projections (AC43–AC56). qa-progress
// does not recalculate these measures; it retains their semantics and gaps.
const requireKeys = (value, keys) => keys.every(key => value && Object.hasOwn(value, key))

export function projectCustomerClock(projection) {
  if (!projection) return { state: 'unsupported', reason: 'customer-source-gap' }
  return { state: 'imported', ...projection,
    limits: 'Reopened uses latest Fixed; incomplete history stays unknown; reduction needs positive baseline and comparability.' }
}

export function projectFeatureCoverage({ obligations = 0, mapped = 0, executed = 0, passed = 0, unknownApplicability = 0 } = {}) {
  if (obligations === 0) return { state: 'unsupported', reason: 'feature-source-gap' }
  return { state: 'imported', obligations, mapped, executed, passed, unknownApplicability,
    rates: { mapped: mapped / obligations, executed: executed / obligations, passed: passed / obligations } }
}

export function projectReleaseGroups(groups = []) {
  return { state: 'imported', groups, compare: 'common-complete-population-only' }
}

export function projectLearning(projection) {
  return projection ? { state: 'imported', ...projection } : { state: 'unsupported', reason: 'learning-source-gap' }
}

export function projectCollaboration(projection) {
  return projection ? { state: 'imported', ...projection } : { state: 'unsupported', reason: 'collaboration-source-gap' }
}

export function projectAiEvaluation(projection) {
  if (!projection) return { state: 'unsupported', reason: 'evaluation-source-gap' }
  if (projection.replacedBy) throw new Error('INVALID_REQUEST')
  return { state: 'imported', ...projection, pairwiseReduction: 'median-of-pair-percentages' }
}

export function projectRetrieval(projection) {
  return projection ? { state: 'imported', ...projection } : { state: 'unsupported', reason: 'retrieval-source-gap' }
}

export function projectAccess(projection) {
  return projection ? { state: 'imported', ...projection,
    limits: 'Actor string or network denial is not permission proof.' } : { state: 'unsupported', reason: 'access-source-gap' }
}

export function projectPrevention(projection) {
  return { state: 'imported', ...(projection ?? {}), preventedTotals: false, autoTrial: false }
}

export function projectProgressRisk(projection) {
  return projection ? { state: 'imported', ...projection } : { state: 'unsupported', reason: 'progress-risk-source-gap' }
}

export function assembleImports(raw = {}) {
  return {
    customer: projectCustomerClock(raw.customer),
    feature: projectFeatureCoverage(raw.feature ?? {}),
    ai: projectAiEvaluation(raw.ai),
    learning: projectLearning(raw.learning),
    release: projectReleaseGroups(raw.release?.groups ?? raw.release),
    collaboration: projectCollaboration(raw.collaboration),
    retrieval: projectRetrieval(raw.retrieval),
    access: projectAccess(raw.access),
    prevention: projectPrevention(raw.prevention),
    progressRisk: projectProgressRisk(raw.progressRisk),
  }
}

export { requireKeys }
