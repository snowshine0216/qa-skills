import { describe, it, expect } from 'vitest'
import {
  stripPriorityTag, isScenarioLine, matchingScenarioLines,
  findScenarioBlock, removeScenarioBlock, computeBaseIndent,
} from '../../lib/scenarioOps/scenarioBlockEngine.mjs'

const draft = [
  '- Category',
  '    - Subcategory',
  '        - <P1> Sort ascending — currency',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = currency',
  '        - <P1> Sort ascending — date',
  '            - Iterates: metric-data-type-rows = date',
].join('\n')

describe('scenarioBlockEngine', () => {
  it('strips leading and trailing <P#> tags', () => {
    expect(stripPriorityTag('<P1> Foo')).toBe('Foo')
    expect(stripPriorityTag('Foo <P2>')).toBe('Foo')
  })
  it('detects scenario lines by the <P#> tag only', () => {
    expect(isScenarioLine('<P1> Foo')).toBe(true)
    expect(isScenarioLine('Subcategory')).toBe(false)
  })
  it('finds an unambiguous scenario block by tag-stripped title', () => {
    const lines = draft.split('\n')
    const block = findScenarioBlock(lines, 'Sort ascending — currency')
    expect(block).toEqual({ start: 2, end: 5 })
  })
  it('removes a scenario block by exact title', () => {
    const lines = draft.split('\n')
    const out = removeScenarioBlock(lines, { scenario_title: 'Sort ascending — date', disposition: 'merged-into' })
    expect(out.join('\n')).not.toContain('Sort ascending — date')
    expect(out.join('\n')).toContain('Sort ascending — currency')
  })
  it('computeBaseIndent returns the shallowest bullet indent', () => {
    expect(computeBaseIndent(draft.split('\n'))).toBe(0)
  })
  it('throws REFINE_APPLY_AMBIGUOUS_TITLE on duplicate titles', () => {
    const dup = ['        - <P1> X', '        - <P1> X'].join('\n').split('\n')
    expect(() => findScenarioBlock(dup, 'X')).toThrow(/AMBIGUOUS_TITLE/)
  })
  it('matchingScenarioLines ignores step lines that merely mention <P#>', () => {
    const lines = ['        - <P1> Real', '            - verify the <P2> flag renders'].join('\n').split('\n')
    expect(matchingScenarioLines(lines, 'Real')).toEqual([0])
  })
})
