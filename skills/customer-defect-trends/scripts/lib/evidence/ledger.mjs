import { freezeDeep } from './coverageCellIdentity.mjs'

export function buildRequirementLedger({
  applicability = {}, scenarios = [], requirementInventory = null,
} = {}) {
  const planIdentity = applicability.selectedIdentity ? freezeDeep(applicability.selectedIdentity) : null
  if (requirementInventory != null && requirementInventory.kind !== 'known-planned-scenarios') {
    return freezeDeep({
      status: applicability.status ?? requirementInventory.completeness ?? 'unknown',
      planIdentity,
      kind: requirementInventory.kind ?? 'behavioral-requirements',
      completeness: requirementInventory.completeness ?? 'unknown',
      sourceId: requirementInventory.sourceId ?? null,
      version: requirementInventory.version ?? null,
      digest: requirementInventory.digest ?? null,
      requirements: requirementInventory.requirements ?? [],
      requiredCellIds: requirementInventory.requiredCellIds ?? [],
      admission: requirementInventory.admission ?? null,
      reason: requirementInventory.reason ?? null,
      evidenceIds: requirementInventory.evidenceIds ?? [],
    })
  }
  return freezeDeep({
    status: applicability.status ?? 'unknown',
    planIdentity,
    kind: 'known-planned-scenarios',
    completeness: requirementInventory?.completeness ?? 'unknown',
    requirements: requirementInventory?.requirements ?? scenarios,
  })
}

export function buildAttemptLedger({ execution = {} } = {}) {
  return freezeDeep({
    status: execution.status ?? 'unknown',
    attempts: execution.attempts,
    rejected: execution.rejected,
  })
}
