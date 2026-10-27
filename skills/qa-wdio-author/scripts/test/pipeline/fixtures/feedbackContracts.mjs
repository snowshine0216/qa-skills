import { cloneJson } from '../../contract/loadFixture.mjs'

export function withSourceRequirements(contract, sourceRequirements) {
  const next = cloneJson(contract)
  const extra = (sourceRequirements || []).filter(
    (row) => !next.requirements.some((req) => req.id === row.id),
  )
  if (extra.length === 0) return next
  const caseId = next.selected_cases[0].id
  next.requirements = [...next.requirements, ...extra]
  next.selected_cases[0] = {
    ...next.selected_cases[0],
    source_requirement_ids: [
      ...next.selected_cases[0].source_requirement_ids,
      ...extra.map((row) => row.id),
    ],
  }
  next.coverage_map = [
    ...next.coverage_map,
    ...extra.map((row) => ({
      requirement_id: row.id,
      disposition: 'selected_case',
      case_ids: [caseId],
      evidence_refs: [],
      rationale: '',
    })),
  ]
  return next
}

export function withAction(contract, action) {
  const next = cloneJson(contract)
  const [first, ...rest] = next.selected_cases[0].procedure.steps
  next.selected_cases[0] = {
    ...next.selected_cases[0],
    procedure: {
      ...next.selected_cases[0].procedure,
      steps: [{ ...first, action }, ...rest],
    },
  }
  return next
}

