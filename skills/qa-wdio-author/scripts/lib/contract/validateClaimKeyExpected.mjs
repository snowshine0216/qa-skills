function listed(value) {
  return Array.isArray(value) ? value : []
}

function stepClaimKeys(step) {
  if (Array.isArray(step?.claim_keys)) return step.claim_keys.filter(Boolean)
  if (step?.claim_key) return [step.claim_key]
  return []
}

function sourceExpectedByClaimKey(requirements) {
  const map = new Map()
  for (const requirement of listed(requirements)) {
    for (const step of listed(requirement?.steps)) {
      for (const key of stepClaimKeys(step)) map.set(key, step.expected)
    }
  }
  return map
}

export function claimKeyExpectedErrors(requirements, selectedCases) {
  const expectedByKey = sourceExpectedByClaimKey(requirements)
  return listed(selectedCases).flatMap((item, caseIndex) => (
    listed(item?.procedure?.steps).flatMap((step, stepIndex) => (
      stepClaimKeys(step).flatMap((key) => {
        const field = `selected_cases[${caseIndex}].procedure.steps[${stepIndex}]`
        if (!expectedByKey.has(key)) {
          return [`${field} claim_key ${key} is missing from source requirements`]
        }
        if (step.expected !== expectedByKey.get(key)) {
          return [`${field} expected must equal source expected for claim_key ${key}`]
        }
        return []
      })
    ))
  ))
}

export function claimKeyExpectedResult(requirements, selectedCases) {
  const errors = claimKeyExpectedErrors(requirements, selectedCases)
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors }
}
