import { describe, it, expect } from 'vitest'
import { computeCoverageMatch, DEFAULT_THRESHOLDS, DEFAULT_ALIASES } from '../lib/coverageMatch.mjs'

describe('DEFAULT_THRESHOLDS', () => {
  it('sets both top_level and sub_level to 1.0', () => {
    expect(DEFAULT_THRESHOLDS).toEqual({ top_level: 1.0, sub_level: 1.0 })
  })
})

describe('computeCoverageMatch', () => {
  it('returns ok validators when generated plan fully covers golden headings', () => {
    const golden = '## Happy Path\n### Login\n### Logout\n## Error Handling\n### 404\n'
    const generated = '## Happy Path\n### Login\n### Logout\n## Error Handling\n### 404\n'
    const { quantitative, validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })

    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
    expect(validators.find((v) => v.id === 'coverage_match_sub').ok).toBe(true)
    expect(quantitative.top_level_ratio).toBe(1.0)
    expect(quantitative.sub_level_ratio).toBe(1.0)
  })

  it('fails coverage_match_top when generated misses a golden top-level heading', () => {
    const golden = '## Happy Path\n## Error Handling\n'
    const generated = '## Happy Path\n'
    const { quantitative, validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })

    const top = validators.find((v) => v.id === 'coverage_match_top')
    expect(top.ok).toBe(false)
    expect(top.failure).toMatch(/50%|threshold/i)
    expect(quantitative.top_level_ratio).toBe(0.5)
  })

  it('fails coverage_match_sub when generated misses golden sub-level headings', () => {
    const golden = '## Section\n### Alpha\n### Beta\n### Gamma\n'
    const generated = '## Section\n### Alpha\n'
    const { quantitative, validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })

    const sub = validators.find((v) => v.id === 'coverage_match_sub')
    expect(sub.ok).toBe(false)
    expect(quantitative.sub_level_ratio).toBeCloseTo(1 / 3)
  })

  it('passes with a custom lower threshold when partial coverage is acceptable', () => {
    const golden = '## A\n## B\n## C\n'
    const generated = '## A\n## B\n'
    const { validators } = computeCoverageMatch({
      goldenPlan: golden,
      generatedPlan: generated,
      thresholds: { top_level: 0.5, sub_level: 1.0 },
    })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('normalises headings via labelMap aliases before comparing', () => {
    const golden = '## Error Handling\n'
    const generated = '## Error Cases\n'
    const { validators } = computeCoverageMatch({
      goldenPlan: golden,
      generatedPlan: generated,
      labelMap: { 'error cases': 'error handling' },
    })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('treats empty golden plan as fully covered (ratio 1.0)', () => {
    const { quantitative, validators } = computeCoverageMatch({
      goldenPlan: '',
      generatedPlan: '## New Section\n',
    })
    expect(quantitative.top_level_ratio).toBe(1.0)
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('returns correct counts in quantitative output', () => {
    const golden = '## A\n## B\n### a1\n### a2\n'
    const generated = '## A\n## B\n## C\n### a1\n### a2\n### a3\n'
    const { quantitative } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })

    expect(quantitative.golden_top_count).toBe(2)
    expect(quantitative.generated_top_count).toBe(3)
    expect(quantitative.golden_sub_count).toBe(2)
    expect(quantitative.generated_sub_count).toBe(3)
  })
})

describe('DEFAULT_ALIASES', () => {
  it('exports DEFAULT_ALIASES as a non-empty object', () => {
    expect(typeof DEFAULT_ALIASES).toBe('object')
    expect(Object.keys(DEFAULT_ALIASES).length).toBeGreaterThan(0)
  })

  it('maps e2e to endtoend (lowercase keys)', () => {
    expect(DEFAULT_ALIASES['e2e']).toBe('endtoend')
  })

  it('maps error handling to error handling / recovery', () => {
    expect(DEFAULT_ALIASES['error handling']).toBe('error handling / recovery')
  })

  it('maps acc to core functional flows', () => {
    expect(DEFAULT_ALIASES['acc']).toBe('core functional flows')
  })
})

describe('computeCoverageMatch with DEFAULT_ALIASES applied', () => {
  it('treats E2E in generated as matching EndToEnd in golden by default', () => {
    const golden = '## EndToEnd\n### scenario\n'
    const generated = '## E2E\n### scenario\n'
    const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('treats Error Handling in generated as matching Error Handling / Recovery in golden by default', () => {
    const golden = '## Error Handling / Recovery\n'
    const generated = '## Error Handling\n'
    const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(validators.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })

  it('explicit labelMap merges on top of DEFAULT_ALIASES', () => {
    const golden = '## CustomSection\n'
    const generated = '## MySection\n'
    const { validators: withoutMap } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
    expect(withoutMap.find((v) => v.id === 'coverage_match_top').ok).toBe(false)
    const { validators: withMap } = computeCoverageMatch({
      goldenPlan: golden,
      generatedPlan: generated,
      labelMap: { 'mysection': 'customsection' },
    })
    expect(withMap.find((v) => v.id === 'coverage_match_top').ok).toBe(true)
  })
})
