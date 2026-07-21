import { describe, it, expect } from 'vitest'
import { CONTRACT_SOURCES, SOURCE_ACCOUNTING_OUTCOMES, deriveSourceAccounting, sourceAccountingErrors } from '../lib/spineSourceAccounting.mjs'

// Focused pin of the physical-home import surface (spineCompletenessContract.test.mjs
// already exercises the full behavior, including every deriveSourceAccounting
// branch, via the facade re-export).
describe('spineSourceAccounting (leaf module)', () => {
  it('exports the contract-sources and outcome enums', () => {
    expect(CONTRACT_SOURCES).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    expect(SOURCE_ACCOUNTING_OUTCOMES).toEqual(['used', 'empty', 'unreachable', 'not-applicable'])
  })

  it('deriveSourceAccounting emits exactly the three CONTRACT_SOURCES in order', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [] },
      taxonomy: { readable: true, path: 't' },
    })
    expect(sa.map((e) => e.source)).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })

  it('sourceAccountingErrors flags a missing source_accounting array', () => {
    expect(sourceAccountingErrors({})).toEqual(['source_accounting must be an array (required at spine_contract_version >= 2)'])
  })
})
