import { describe, expect, it } from 'vitest'
import { validateContract } from '../../lib/contract/validate.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

function actionable() {
  return cloneJson(loadContractFixture('v2-actionable'))
}

describe('validateContract v2 coverage ledger', () => {
  it('rejects extra requirement keys', () => {
    const input = actionable()
    input.requirements = [{ ...input.requirements[0], qpo_disposition: 'e2e_candidate' }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'requirements[0] must have exact keys id, source_kind, title, priority, targets, steps',
    )
  })

  it('rejects extra coverage_map keys', () => {
    const input = actionable()
    input.coverage_map = [{ ...input.coverage_map[0], notes: 'extra' }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'coverage_map[0] must have exact keys requirement_id, disposition, case_ids, evidence_refs, rationale',
    )
  })

  it('rejects a missing coverage_map row', () => {
    const input = actionable()
    input.coverage_map = []
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('requirement operator-request-04 has no coverage_map row')
  })

  it('rejects a duplicate coverage_map row', () => {
    const input = actionable()
    input.coverage_map = [input.coverage_map[0], { ...input.coverage_map[0] }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'coverage_map[1] duplicates requirement_id operator-request-04',
    )
  })

  it('rejects a dangling coverage_map requirement_id', () => {
    const input = actionable()
    input.coverage_map = [
      ...input.coverage_map,
      {
        requirement_id: 'req_deadbeef',
        disposition: 'deferred',
        case_ids: [],
        evidence_refs: [],
        rationale: 'unknown leftover',
      },
    ]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[1].requirement_id is not in requirements')
  })

  it('rejects a selected_case that names an unknown case id', () => {
    const input = actionable()
    input.coverage_map = [{ ...input.coverage_map[0], case_ids: ['TC-MISSING'] }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[0].case_ids[0] is not in selected_cases')
  })

  it('rejects lower_level without evidence and deferred without rationale', () => {
    const lower = actionable()
    lower.coverage_map = [{
      requirement_id: 'operator-request-04',
      disposition: 'lower_level',
      case_ids: [],
      evidence_refs: [],
      rationale: '',
    }]
    expect(validateContract(lower).errors).toContain(
      'coverage_map[0].evidence_refs must include a non-empty string',
    )

    const deferred = actionable()
    deferred.coverage_map = [{
      requirement_id: 'operator-request-04',
      disposition: 'deferred',
      case_ids: [],
      evidence_refs: [],
      rationale: '',
    }]
    expect(validateContract(deferred).errors).toContain(
      'coverage_map[0].rationale must be a non-empty string',
    )
  })

  it('rejects selected_cases source_requirement_ids that are not in requirements', () => {
    const input = actionable()
    input.selected_cases = [{
      ...input.selected_cases[0],
      source_requirement_ids: ['req_missing'],
    }]
    const result = validateContract(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0].source_requirement_ids[0] is not in requirements',
    )
  })
})
