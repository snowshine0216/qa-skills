import { describe, it, expect } from 'vitest'
import {
  caseModeErrors,
  procedureErrors,
  sourceRequirementIdErrors,
} from '../../lib/contract/validateProcedure.mjs'
import { validateContract } from '../../lib/contract/validate.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

const PREFIX = 'selected_cases[0]'

describe('caseModeErrors', () => {
  it('rejects a missing or empty modes array', () => {
    expect(caseModeErrors(undefined, PREFIX)).toEqual([
      'selected_cases[0].modes must be a non-empty array',
    ])
    expect(caseModeErrors([], PREFIX)).toEqual([
      'selected_cases[0].modes must be a non-empty array',
    ])
  })

  it('rejects unknown and duplicate modes', () => {
    expect(caseModeErrors(['editing'], PREFIX)).toEqual([
      'selected_cases[0].modes[0] must be authoring, consumption or api',
    ])
    expect(caseModeErrors(['authoring', 'authoring'], PREFIX)).toEqual([
      'selected_cases[0].modes must be unique',
    ])
  })

  it('accepts an API-only case and refuses api mixed with a UI mode', () => {
    expect(caseModeErrors(['api'], PREFIX)).toEqual([])
    expect(caseModeErrors(['api', 'consumption'], PREFIX)).toEqual([
      'selected_cases[0].modes must not combine api with authoring or consumption',
    ])
  })
})

describe('sourceRequirementIdErrors', () => {
  it('rejects an empty list and blank ids', () => {
    expect(sourceRequirementIdErrors([], PREFIX)).toEqual([
      'selected_cases[0].source_requirement_ids must be a non-empty array',
    ])
    expect(sourceRequirementIdErrors(['  '], PREFIX)).toEqual([
      'selected_cases[0].source_requirement_ids[0] must be a non-empty string',
    ])
  })
})

describe('procedureErrors', () => {
  it('rejects a missing procedure object', () => {
    expect(procedureErrors(undefined, PREFIX)).toEqual([
      'selected_cases[0].procedure must be an object',
    ])
  })

  it('rejects extra procedure keys', () => {
    const procedure = loadContractFixture('v2-procedure-extra-key').selected_cases[0].procedure
    expect(procedureErrors(procedure, PREFIX)).toContain(
      'selected_cases[0].procedure must have exact keys preconditions, steps, cleanup, oracle_refs',
    )
  })

  it('rejects zero steps and action without expected', () => {
    expect(procedureErrors(
      loadContractFixture('v2-zero-step').selected_cases[0].procedure,
      PREFIX,
    )).toContain('selected_cases[0].procedure.steps must be a non-empty array')
    expect(procedureErrors(
      loadContractFixture('v2-action-without-expected').selected_cases[0].procedure,
      PREFIX,
    )).toContain(
      'selected_cases[0].procedure.steps[0] must have exact keys action, expected',
    )
  })

  it('rejects a blank expected after trim', () => {
    const procedure = cloneJson(
      loadContractFixture('v2-actionable').selected_cases[0].procedure,
    )
    procedure.steps[0].expected = '   '
    expect(procedureErrors(procedure, PREFIX)).toContain(
      'selected_cases[0].procedure.steps[0].expected must be a non-empty string',
    )
  })
})

describe('validateContract procedure fixtures', () => {
  it('fails purpose-only, zero-step, action-without-expected, and extra procedure keys', () => {
    const purposeOnly = validateContract(loadContractFixture('v2-purpose-only'))
    expect(purposeOnly.ok).toBe(false)
    expect(purposeOnly.errors.some((error) => error.includes('procedure'))).toBe(true)

    const zeroStep = validateContract(loadContractFixture('v2-zero-step'))
    expect(zeroStep.ok).toBe(false)
    expect(zeroStep.errors).toContain(
      'selected_cases[0].procedure.steps must be a non-empty array',
    )

    const unpaired = validateContract(loadContractFixture('v2-action-without-expected'))
    expect(unpaired.ok).toBe(false)
    expect(unpaired.errors).toContain(
      'selected_cases[0].procedure.steps[0] must have exact keys action, expected',
    )

    const extra = validateContract(loadContractFixture('v2-procedure-extra-key'))
    expect(extra.ok).toBe(false)
    expect(extra.errors).toContain(
      'selected_cases[0].procedure must have exact keys preconditions, steps, cleanup, oracle_refs',
    )
  })
})
