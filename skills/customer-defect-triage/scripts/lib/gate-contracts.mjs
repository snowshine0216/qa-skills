const contract = (automated, eyeball) => Object.freeze({
  automated: Object.freeze(automated),
  eyeball: Object.freeze(eyeball),
})

export const STAGE_GATE_CONTRACTS = Object.freeze({
  1: contract(['A1', 'A2', 'A3', 'A4', 'A5'], ['E1', 'E2']),
  2: contract(['A1', 'A2', 'A3', 'A4', 'A5'], ['E1', 'E2']),
  3: contract(['A1', 'A2', 'A3', 'A4', 'A5'], ['E1']),
  4: contract(['A1', 'A2', 'A3', 'A4', 'A5'], ['E1', 'E2']),
  5: contract(['A1', 'A2', 'A3', 'A4'], ['E1', 'E2']),
  6: contract(['A1', 'A2', 'A3', 'A4', 'A5', 'A6'], ['E1', 'E2']),
  7: contract(['A1', 'A2', 'A3', 'A4', 'A5'], ['E1']),
})

const requiredIds = ({ automated, eyeball }) => [...automated, ...eyeball]

export const stageGateContract = (stage) => STAGE_GATE_CONTRACTS[stage] ?? null

export const evidenceRequirementMessage = (stage, contract) =>
  `Stage ${stage} requires automated ${contract.automated.join(',')} and eyeball ${contract.eyeball.join(',')}`

export const validateEvidenceSelection = (stage, selectedIds) => {
  const selected = Array.isArray(selectedIds) ? selectedIds : []
  const expected = stageGateContract(stage)
  if (!expected) throw new Error(`Stage ${stage} has no registered evidence contract`)
  const required = requiredIds(expected)
  const isExact = selected.length === required.length &&
    new Set(selected).size === selected.length &&
    required.every((id) => selected.includes(id))
  if (!isExact) throw new Error(evidenceRequirementMessage(stage, expected))
  return expected
}

export const validateEvidenceGroups = (stage, automatedIds, eyeballIds) => {
  const contract = validateEvidenceSelection(stage, [...automatedIds, ...eyeballIds])
  const hasExpectedGroups = contract.automated.every((id) => automatedIds.includes(id)) &&
    contract.eyeball.every((id) => eyeballIds.includes(id))
  if (!hasExpectedGroups) throw new Error(evidenceRequirementMessage(stage, contract))
  return contract
}
