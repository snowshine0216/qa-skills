import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { validateSpineCoverage } from '../../lib/spine/spineCoverageValidator.mjs'

const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute', 'Consolidation'] }], interactions: [] }

describe('phase-6 spine coverage fixture (item 003, origin §7)', () => {
  it('a bare-sampled dimension (one value exercised, all value rows mapped to it) fails', () => {
    const plan = [
      'Plan',
      '- Core',
      '    - Sort',
      '        - Sort a column <P1>',
      '            - Sort a Metric column',
      '                - Rows reorder',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    const title = scenarios[0].title
    const mapping = { 'object-type:Metric': title, 'object-type:Attribute': title, 'object-type:Consolidation': title }
    const r = validateSpineCoverage(spine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Attribute/)
    expect(r.failures.join(' ')).toMatch(/object-type:Consolidation/)
  })

  it('one iterating scenario declaring every spine value passes', () => {
    const plan = [
      'Plan',
      '- Core',
      '    - Sort',
      '        - Sort every object type <P1>',
      '            - Iterates: object-type = Metric; Attribute; Consolidation',
      '            - For each declared value, sort a column of that type',
      '                - Rows reorder',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    const title = scenarios[0].title
    const mapping = { 'object-type:Metric': title, 'object-type:Attribute': title, 'object-type:Consolidation': title }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })
})
