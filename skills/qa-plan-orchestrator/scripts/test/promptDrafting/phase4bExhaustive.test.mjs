import { describe, it, expect } from 'vitest'
import { buildPhase4bExhaustiveDescription } from '../../lib/phaseDescriptions/phase4bExhaustive.mjs'
import { ITERATES_GRAMMAR_LINE } from '../../lib/phaseDescriptions/iteratesGrammar.mjs'

const args = { featureId: 'FEAT1', runDir: '/r', paths: { inputDraftPath: '/r/in.md', outputDraftPath: '/r/out.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' }

describe('buildPhase4bExhaustiveDescription (flag-on)', () => {
  const p = buildPhase4bExhaustiveDescription(args)
  it('suppresses the priority-budget directive', () => {
    expect(p).not.toMatch(/PRIORITY BUDGET:/)
  })
  it('instructs authoring the Journey Synthesis Table from the compressed draft (RD-Q1)', () => {
    expect(p).toMatch(/## Journey Synthesis Table/)
    expect(p).toMatch(/author/i)
  })
  it('preserves the byte-pinned Iterates grammar (shared constant)', () => {
    expect(p).toContain(ITERATES_GRAMMAR_LINE)
    expect(p).toMatch(/preserve[^\n]*Iterates:/i)
  })
})
