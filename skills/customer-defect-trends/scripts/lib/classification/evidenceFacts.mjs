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
  const inventory = lookup?.requirementInventory
  if (inventory?.kind !== 'behavioral-requirements' || inventory.completeness !== 'complete') return false
  const evidence = [
    ...(inventory.admission?.evidenceIds ?? []),
    ...(inventory.evidenceIds ?? []),
  ]
  return evidence.length > 0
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
  if (complaint?.checkId && scenario?.checkId && scenario.checkId === complaint.checkId) return true
  if (complaint?.requirementId && scenario?.requirementId === complaint.requirementId) return true
  return false
}

export function exactScenarios(lookup) {
  const complaint = complaintScenario(lookup)
  return plannedScenarios(lookup).filter((scenario) => isExactScenario(scenario, complaint))
}

function attemptsFor(lookup, scenario) {
  return (lookup?.executed?.attempts ?? []).filter((attempt) => (
    attempt.scenarioId === scenario.id
    || (attempt.checkId && attempt.checkId === scenario.checkId)
    || (attempt.assertionRef && attempt.assertionRef === scenario.assertionRef)
  ))
}

function executionInventoryComplete(lookup) {
  return lookup?.executionInventoryComplete === true
    || lookup?.executed?.inventoryComplete === true
}

export function unexecutedExactScenarios(lookup) {
  if (!executionInventoryComplete(lookup)) return []
  return exactScenarios(lookup).filter((scenario) => attemptsFor(lookup, scenario).length === 0)
}

export function adjacentOmission(lookup) {
  if (!inventoryDeclaredComplete(lookup)) return false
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
