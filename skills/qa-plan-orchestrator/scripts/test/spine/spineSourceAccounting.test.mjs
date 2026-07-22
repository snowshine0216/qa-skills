import { describe, it, expect } from 'vitest'
import { CONTRACT_SOURCES, SOURCE_ACCOUNTING_OUTCOMES, deriveSourceAccounting, sourceAccountingErrors } from '../../lib/spine/spineSourceAccounting.mjs'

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

  it('flags a missing required entry', () => {
    const spine = { source_accounting: [{ source: 'capability_matrix', outcome: 'used', evidence: 'x' }] }
    const errors = sourceAccountingErrors(spine)
    expect(errors).toContain('source_accounting is missing the "sibling_plans" entry')
    expect(errors).toContain('source_accounting is missing the "taxonomy_backstop" entry')
  })

  it('flags a duplicate entry for the same source', () => {
    const spine = {
      source_accounting: [
        { source: 'capability_matrix', outcome: 'used', evidence: 'x' },
        { source: 'capability_matrix', outcome: 'used', evidence: 'y' },
        { source: 'sibling_plans', outcome: 'used', evidence: 'z' },
        { source: 'taxonomy_backstop', outcome: 'used', evidence: 'w' },
      ],
    }
    expect(sourceAccountingErrors(spine)).toContain('source_accounting has 2 duplicate "capability_matrix" entries (exactly one required)')
  })

  it('flags an unexpected source not in CONTRACT_SOURCES', () => {
    const spine = {
      source_accounting: [
        { source: 'capability_matrix', outcome: 'used', evidence: 'x' },
        { source: 'sibling_plans', outcome: 'used', evidence: 'y' },
        { source: 'taxonomy_backstop', outcome: 'used', evidence: 'z' },
        { source: 'mystery_source', outcome: 'used', evidence: 'q' },
      ],
    }
    expect(sourceAccountingErrors(spine)).toContain(
      'source_accounting has an unexpected source "mystery_source" (allowed: capability_matrix|sibling_plans|taxonomy_backstop)'
    )
  })

  it('flags an entry that is not an object', () => {
    const spine = { source_accounting: [null] }
    expect(sourceAccountingErrors(spine)).toContain('source_accounting entry is not an object')
  })

  it('flags an invalid outcome value', () => {
    const spine = { source_accounting: [{ source: 'capability_matrix', outcome: 'bogus', evidence: 'x' }] }
    expect(sourceAccountingErrors(spine)).toContain(
      'source_accounting "capability_matrix" has invalid outcome "bogus" (allowed: used|empty|unreachable|not-applicable)'
    )
  })

  it('flags a missing evidence pointer', () => {
    const spine = { source_accounting: [{ source: 'capability_matrix', outcome: 'used', evidence: '' }] }
    expect(sourceAccountingErrors(spine)).toContain('source_accounting "capability_matrix" is missing an evidence pointer')
  })

  it('flags a missing reason on a non-"used" outcome', () => {
    const spine = { source_accounting: [{ source: 'capability_matrix', outcome: 'empty', evidence: 'x' }] }
    expect(sourceAccountingErrors(spine)).toContain('source_accounting "capability_matrix" (outcome empty) is missing a reason')
  })

  it('deriveSourceAccounting: capability entry — no slug reports the unmapped reason verbatim', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [] },
      taxonomy: { readable: true, path: 't' },
    })
    const capability = sa.find((e) => e.source === 'capability_matrix')
    expect(capability).toEqual({
      source: 'capability_matrix',
      outcome: 'not-applicable',
      evidence: 'p',
      reason: 'no capability_matrix slug (unmapped feature — no legacy capability article associated)',
    })
  })

  it('deriveSourceAccounting: capability entry — a gatedReason overrides the default unmapped reason', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [], gatedReason: 'explicitly not-applicable' },
      taxonomy: { readable: true, path: 't' },
    })
    expect(sa.find((e) => e.source === 'capability_matrix').reason).toBe('explicitly not-applicable')
  })

  it('deriveSourceAccounting: capability entry — a slug with no resolved article is unreachable', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: 'my-slug', resolvedPath: null, expectedPath: '/expected/path.md', consumed: [] },
      taxonomy: { readable: true, path: 't' },
    })
    const capability = sa.find((e) => e.source === 'capability_matrix')
    expect(capability.outcome).toBe('unreachable')
    expect(capability.reason).toBe('capability_matrix slug "my-slug" present but no article resolved at /expected/path.md')
  })

  it('deriveSourceAccounting: capability entry — a resolved article with no consumed rows is empty', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: 'my-slug', resolvedPath: '/resolved.md', expectedPath: 'p', consumed: [] },
      taxonomy: { readable: true, path: 't' },
    })
    const capability = sa.find((e) => e.source === 'capability_matrix')
    expect(capability.outcome).toBe('empty')
    expect(capability.reason).toBe(
      'capability-matrix article resolved but no spine dimension proved consumption (valid capability:my-slug#<stanza-id> token + matching id + value subset)'
    )
  })

  it('deriveSourceAccounting: sibling entry — a manifestError reports unreachable with the error as reason', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm', manifestError: 'ENOENT-but-not-really: disk error' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [] },
      taxonomy: { readable: true, path: 't' },
    })
    expect(sa.find((e) => e.source === 'sibling_plans')).toEqual({
      source: 'sibling_plans',
      outcome: 'unreachable',
      evidence: 'm',
      reason: 'ENOENT-but-not-really: disk error',
    })
  })

  it('deriveSourceAccounting: taxonomy entry — unreadable reports the default reason verbatim', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [] },
      taxonomy: { readable: false, path: 't' },
    })
    expect(sa.find((e) => e.source === 'taxonomy_backstop')).toEqual({
      source: 'taxonomy_backstop',
      outcome: 'unreachable',
      evidence: 't',
      reason: 'interrogation-taxonomy.md unreadable',
    })
  })
})
