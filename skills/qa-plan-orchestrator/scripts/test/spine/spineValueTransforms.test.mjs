import { describe, it, expect } from 'vitest'
import { applySpineValueSanitizer, sanitizePlatformMatrixTokens, expandPerAxisDimensions } from '../../lib/spine/spineValueTransforms.mjs'

// Focused pin of the physical-home import surface (spineResolverInputs.test.mjs
// already exercises full sanitize/expand behavior via the facade re-export).
describe('spineValueTransforms (leaf module)', () => {
  it('applySpineValueSanitizer strips ";" from dimension ids/values', () => {
    const spine = { dimensions: [{ id: 'd;1', values: ['a;b', 'c'] }] }
    const out = applySpineValueSanitizer(spine)
    expect(out.dimensions[0].id).not.toContain(';')
    expect(out.dimensions[0].values[0]).not.toContain(';')
  })

  it('sanitizePlatformMatrixTokens strips ";" from token and modes', () => {
    const spine = { platform_matrix: [{ token: 'lib;report', modes: ['auth;oring'] }] }
    const out = sanitizePlatformMatrixTokens(spine)
    expect(out.platform_matrix[0].token).not.toContain(';')
    expect(out.platform_matrix[0].modes[0]).not.toContain(';')
  })

  it('expandPerAxisDimensions replaces a multi-axis dimension with one per axis', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: ['Integer'] }] }
    const stanzas = [{ id: 'metric-data-type', axes: ['rows', 'columns'] }]
    const out = expandPerAxisDimensions(spine, stanzas)
    expect(out.dimensions.map((d) => d.id).sort()).toEqual(['metric-data-type-columns', 'metric-data-type-rows'])
  })

  it('expandPerAxisDimensions passes through unchanged when no stanza has >1 axes', () => {
    const spine = { dimensions: [{ id: 'sort-flow', values: ['enabled'] }] }
    expect(expandPerAxisDimensions(spine, [])).toEqual(spine)
  })
})
