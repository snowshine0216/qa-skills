import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase4aDescription } from '../../lib/phaseDescriptions/phase4a.mjs'
import { buildPhase4bDescription } from '../../lib/phaseDescriptions/phase4b.mjs'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'references')

describe('phase 4a/4b contract carries matrix + roll-up-ban + common-setup rules', () => {
  it('the 4a prompt names the Applies-to matrix, the roll-up ban, and Common Setup', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toMatch(/Applies to:/)
    expect(p).toMatch(/consistent across surfaces/i)  // the banned roll-up phrasing, referenced as banned
    expect(p).toMatch(/Common Setup|CS-1/)
  })
  it('the contract references select from platform_matrix verbatim', () => {
    expect(readFileSync(join(REF, 'phase4a-contract.md'), 'utf8')).toMatch(/platform_matrix/)
  })
})

describe('phase 4a Dimension iteration mandate (item 003)', () => {
  const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
  const RUBRIC = join(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md')

  // The canonical grammar line, extracted from rubric v3 rule 3 at runtime so the test
  // enforces BYTE identity (incl. the trailing U+2026) rather than a retyped literal.
  function canonicalGrammarLine() {
    const line = readFileSync(RUBRIC, 'utf8').split('\n').find((l) => l.includes('- Iterates: <dimension-id>'))
    if (!line) throw new Error('rubric grammar line not found')
    return line.trim()
  }

  it('the 4a mandate embeds the Iterates grammar byte-identical to rubric v3 rule 3', () => {
    const grammar = canonicalGrammarLine()
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toContain(grammar)
  })

  it('the 4a mandate names enumerate / iterate / disposition and the "for each declared value" step', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toMatch(/enumerate/)
    expect(p).toMatch(/iterate/)
    expect(p).toMatch(/disposition/)
    expect(p).toMatch(/for each declared value/i)
    expect(p).toMatch(/repeat for all data types/i) // the banned prose roll-up, referenced as banned
  })

  it('the 4a mandate teaches that unit-coverage suggestions are additional', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toContain('unit-coverage suggestions are additional')
  })

  it('the phase4a-contract.md embeds the same grammar line and a Forbidden Structure Iterates entry', () => {
    const grammar = canonicalGrammarLine()
    const contract = readFileSync(join(REPO_ROOT, 'skills/qa-plan-orchestrator/references/phase4a-contract.md'), 'utf8')
    expect(contract).toContain(grammar)
    expect(contract).toMatch(/without an `Iterates:` declaration line/)
    expect(contract).toContain('unit-coverage suggestions are additional')
  })

  it('the 4b preservation block embeds the byte-identical grammar and an Iterates preservation clause', () => {
    const grammar = canonicalGrammarLine()
    const p = buildPhase4bDescription({ featureId: 'X', runDir: '/r', paths: { inputDraftPath: '/r/in.md', outputDraftPath: '/r/out.md' }, task: {}, featureTokenBlock: '' })
    expect(p).toContain(grammar)
    expect(p).toMatch(/preserve[^\n]*Iterates:/i)
  })

  it('the shared ITERATES_GRAMMAR_LINE constant is byte-identical to the rubric (RD-Q4)', async () => {
    const { ITERATES_GRAMMAR_LINE } = await import('../../lib/phaseDescriptions/iteratesGrammar.mjs')
    expect(ITERATES_GRAMMAR_LINE).toBe(canonicalGrammarLine())
  })
})
