import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'

// Category=0 spaces, Subcategory=4, Scenario=8, leaf=12, expected=16 (repo convention).
const scenario = (titleLine, ...leaves) =>
  ['Plan', '- C', '    - S', `        - ${titleLine}`, ...leaves.map((l) => `            ${l}`)].join('\n')

describe('parseQaPlan — Iterates: declaration (item 003)', () => {
  it('absent: no declaration line → iterates [] and all leaves are steps', () => {
    const { scenarios } = parseQaPlan(scenario('Absent <P1>', '- Do a thing', '    - It works'))
    expect(scenarios[0].iterates).toEqual([])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['Do a thing'])
  })

  it('single: one Iterates line (no Applies-to), N values → one entry; the line is not a step', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Single <P1>',
      '- Iterates: metric-data-type = Integer; HTML; Big Decimal',
      '- For each declared value, sort it',
      '    - Rows reorder',
    ))
    expect(scenarios[0].iterates).toEqual([
      { dimension: 'metric-data-type', values: ['Integer', 'HTML', 'Big Decimal'] },
    ])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['For each declared value, sort it'])
    expect(scenarios[0].matrix).toEqual([])
  })

  it('Applies-to then Iterates: both declaration lines parse out of the step list', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Both <P1>',
      '- Applies to: Library-Report/authoring',
      '- Iterates: metric-data-type = Integer; HTML',
      '- For each declared value, sort it',
      '    - Rows reorder',
    ))
    expect(scenarios[0].matrix).toEqual([{ surface: 'Library-Report', mode: 'authoring' }])
    expect(scenarios[0].iterates).toEqual([{ dimension: 'metric-data-type', values: ['Integer', 'HTML'] }])
    expect(scenarios[0].steps.map((s) => s.action)).toEqual(['For each declared value, sort it'])
  })

  it('multiple: two Iterates lines on one scenario → one entry per line, order preserved', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Multi <P1>',
      '- Iterates: metric-data-type = Integer; HTML',
      '- Iterates: object-type = Metric; Attribute',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([
      { dimension: 'metric-data-type', values: ['Integer', 'HTML'] },
      { dimension: 'object-type', values: ['Metric', 'Attribute'] },
    ])
  })

  it('subset: a line declaring 3 of a dimension\'s 4 values parses all 3 (totality is the validator\'s job)', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Subset <P1>',
      '- Iterates: object-type = Metric; Attribute; Consolidation',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates[0].values).toEqual(['Metric', 'Attribute', 'Consolidation'])
  })

  it('parens+spaces: values with parentheses/spaces and a hyphenated dimension id survive verbatim', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Parens <P1>',
      '- Iterates: column-axis-sortable-object-type = Metric (new capability); Attribute; Consolidation',
      '- Do it',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([{
      dimension: 'column-axis-sortable-object-type',
      values: ['Metric (new capability)', 'Attribute', 'Consolidation'],
    }])
  })

  it('malformed (no "="): not emitted; falls through as an ordinary step (lenient, ADR 0012)', () => {
    const { scenarios } = parseQaPlan(scenario(
      'Malformed <P1>',
      '- Iterates: no-equals-sign-here',
      '- Real step',
      '    - ok',
    ))
    expect(scenarios[0].iterates).toEqual([])
    expect(scenarios[0].steps.map((s) => s.action)).toContain('Iterates: no-equals-sign-here')
    expect(scenarios[0].steps.map((s) => s.action)).toContain('Real step')
  })

  it('malformed (empty dimension): falls through as a step', () => {
    const { scenarios } = parseQaPlan(scenario('EmptyDim <P1>', '- Iterates:  = Integer; HTML', '- Real step', '    - ok'))
    expect(scenarios[0].iterates).toEqual([])
  })

  it('malformed (zero non-empty values): falls through as a step', () => {
    const { scenarios } = parseQaPlan(scenario('ZeroVals <P1>', '- Iterates: metric-data-type = ', '- Real step', '    - ok'))
    expect(scenarios[0].iterates).toEqual([])
  })
})
