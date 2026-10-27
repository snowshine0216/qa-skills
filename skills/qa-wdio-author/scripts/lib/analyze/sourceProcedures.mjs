const listed = value => Array.isArray(value) ? value : []
const compact = value => String(value ?? '').replace(/\s+/g, ' ').trim()

function requirementProcedureErrors(requirement, contract) {
  const coverage = listed(contract.coverage_map).find(row => row.requirement_id === requirement.id)
  if (coverage?.disposition !== 'selected_case') return []
  if (!listed(requirement.steps).length) {
    return [`source requirement ${requirement.id} has no explicit action/expectation; defer it or report a planning gap`]
  }
  const cases = listed(coverage.case_ids).flatMap(id => listed(contract.selected_cases).filter(item =>
    item.id === id && listed(item.source_requirement_ids).includes(requirement.id)))
  const steps = cases.flatMap(item => listed(item.procedure?.steps))
  const retained = listed(requirement.steps).reduce(({ index, errors }, source) => {
    const next = steps.findIndex((step, position) => position >= index
      && compact(step.action).includes(compact(source.action))
      && compact(step.expected).includes(compact(source.expected)))
    if (next >= 0) return { index: next + 1, errors }
    const actionExists = steps.some((step, position) => position >= index
      && compact(step.action).includes(compact(source.action)))
    const error = actionExists
      ? `selected procedure expected must equal source expected for ${requirement.id}`
      : `source action and expectation for ${requirement.id} are missing or reordered in selected procedures`
    return { index, errors: [...errors, error] }
  }, { index: 0, errors: [] })
  return retained.errors
}

/** Pure: executable generic cases retain source action/outcome pairs in source order. */
export function sourceProcedureErrors(requirements, contract) {
  return listed(requirements).flatMap(row => requirementProcedureErrors(row, contract))
}
