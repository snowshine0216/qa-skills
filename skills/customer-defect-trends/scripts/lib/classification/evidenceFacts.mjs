const passResults = new Set(['passed', 'pass'])

const sourceIdentity = (row) => row?.identity ?? row ?? null

export function citationMismatches(citations, lookup) {
  if (!Array.isArray(citations) || citations.length === 0) return []
  const identities = (lookup?.sources ?? []).map(sourceIdentity)
  return citations.filter((citation) => {
    const match = identities.find((identity) => identity?.id === citation.id)
    return !match || (citation.digest != null && match.digest !== citation.digest)
  })
}

export function searchIncomplete(lookup) {
  const search = lookup?.search ?? {}
  if (search.complete === false || search.scope === 'exhausted') return true
  return (lookup?.sources ?? []).some((row) => (
    row.completeness?.truncated === true || row.completeness?.status === 'truncated'
  ))
}

export function inventoryDeclaredComplete(lookup) {
  if (searchIncomplete(lookup) || lookup?.search?.complete !== true) return false
  return lookup?.inventoryComplete === true
    || lookup?.search?.inventoryComplete === true
    || lookup?.planned?.inventoryComplete === true
}

export function plannedScenarios(lookup) {
  return lookup?.planned?.scenarios ?? []
}

function complaintScenario(lookup) {
  return lookup?.complaintScenario ?? lookup?.complaint ?? null
}

function isExactScenario(scenario, complaint) {
  if (scenario?.exact === true || scenario?.matchesComplaint === true) return true
  if (complaint?.id && scenario?.id === complaint.id) return true
  if (complaint?.title && scenario?.title === complaint.title) return true
  return false
}

export function exactScenarios(lookup) {
  const complaint = complaintScenario(lookup)
  return plannedScenarios(lookup).filter((scenario) => isExactScenario(scenario, complaint))
}

function attemptsFor(lookup, scenario) {
  return (lookup?.executed?.attempts ?? []).filter((attempt) => (
    attempt.scenarioId === scenario.id
    || attempt.scenarioTitle === scenario.title
    || (attempt.checkId && attempt.checkId === scenario.checkId)
  ))
}

export function unexecutedExactScenarios(lookup) {
  return exactScenarios(lookup).filter((scenario) => attemptsFor(lookup, scenario).length === 0)
}

export function adjacentOmission(lookup) {
  return plannedScenarios(lookup).length > 0 && exactScenarios(lookup).length === 0
}

export function assertionAdequacyUnknown(lookup) {
  const passes = (lookup?.executed?.attempts ?? []).filter((attempt) => passResults.has(attempt.result))
  if (passes.length === 0) return false
  return passes.every((attempt) => (
    attempt.assertionAdequacy == null || attempt.assertionAdequacy === 'unknown'
  ))
}

export function missingEvidence(lookup) {
  if (!lookup) return true
  if (inventoryDeclaredComplete(lookup) && plannedScenarios(lookup).length === 0) return false
  return lookup.evidenceStatus === 'unknown'
}
