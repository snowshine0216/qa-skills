import { describe, expect, it } from 'vitest'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'

const plan = [
  'Plan', '- Core Functional Flows', '    - Save predicates',
  '        * <P0> Save category predicate',
  '            - Applies to: Library-Report/authoring',
  '            - Iterates: predicate = category prompt',
  '            - Save the category predicate',
  '                - A standalone category predicate is created',
].join('\n')
const obligationLedger = { obligations: [
  { obligation_id: 'o-category', kind: 'input_variant', required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } },
  { obligation_id: 'o-metric', kind: 'input_variant', required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } },
] }
const bindings = { bindings: [
  { obligation_id: 'o-category', disposition: 'represented', targets: [{ dimension_id: 'predicate', value: 'category prompt' }] },
  { obligation_id: 'o-metric', disposition: 'represented', targets: [{ dimension_id: 'predicate', value: 'metric=value prompt' }] },
] }
const spine = { platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }], dimensions: [{ id: 'predicate', values: ['category prompt', 'metric=value prompt'] }], interactions: [] }

describe('validatePlanSpineCoverage', () => {
  it('rejects a missing predicate journey even when the spine value is a bare string', () => {
    const result = validatePlanSpineCoverage({ planText: plan, spine, mapping: { 'predicate:category prompt': 'Save category predicate' }, obligationLedger, bindings, receipt: { status: 'accepted' } })
    expect(result.status).toBe('fail')
    expect(result.failures.join('\n')).toMatch(/o-metric|predicate:metric=value prompt/)
  })

  it('accepts an Iterates scenario that proves both values', () => {
    const both = plan.replace('predicate = category prompt', 'predicate = category prompt; metric=value prompt')
      .replace('Save category predicate', 'Save category and metric predicates')
    const title = 'Save category and metric predicates'
    const mapping = { 'predicate:category prompt': title, 'predicate:metric=value prompt': title }
    expect(validatePlanSpineCoverage({ planText: both, spine, mapping, obligationLedger, bindings, receipt: { status: 'accepted' } }).status).toBe('pass')
  })

  it('rejects invented mapping titles and a non-accepted receipt', () => {
    const result = validatePlanSpineCoverage({ planText: plan, spine, mapping: { 'predicate:category prompt': 'Invented title' }, obligationLedger, bindings, receipt: { status: 'pending_clarification' } })
    expect(result.failures.join('\n')).toMatch(/accepted spine receipt|Invented title/)
  })

  it('rejects Out of Scope mappings and host-prefix-only journey matches through execution projection', () => {
    const outOfScope = plan.replace('Core Functional Flows', 'Out of Scope / Assumptions')
    const mapped = { 'predicate:category prompt': 'Save category predicate' }
    const one = { obligations: [obligationLedger.obligations[0]] }
    const oneBinding = { bindings: [bindings.bindings[0]] }
    expect(validatePlanSpineCoverage({ planText: outOfScope, spine, mapping: mapped, obligationLedger: one, bindings: oneBinding, receipt: { status: 'accepted' } }).status).toBe('fail')

    const wrongArtifact = plan.replace('Library-Report/authoring', 'Library-Dashboard/authoring')
    const oneValueSpine = { ...spine, dimensions: [{ ...spine.dimensions[0], values: ['category prompt'] }] }
    const result = validatePlanSpineCoverage({ planText: wrongArtifact, spine: oneValueSpine, mapping: mapped, obligationLedger: one, bindings: oneBinding, receipt: { status: 'accepted' } })
    expect(result.failures.join('\n')).toMatch(/required client journey/i)
  })
})
