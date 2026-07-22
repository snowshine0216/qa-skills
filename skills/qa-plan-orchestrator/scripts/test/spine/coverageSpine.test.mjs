import { describe, it, expect } from 'vitest'
import { expandSpineToLedgerRows, mergeOperatorOverrides, countSpineDimensionValues } from '../../lib/spine/coverageSpine.mjs'

const spine = {
  dimensions: [
    { id: 'metric-data-type', values: ['Integer', 'HTML'], source: 'kb:x', status: 'confirmed' },
    { id: 'object-type', values: ['derived metric'], source: 'taxonomy', status: 'unconfirmed' },
  ],
  interactions: [{ id: 'subtotal-x-hierarchy', source: 'kb:y' }],
}

describe('expandSpineToLedgerRows', () => {
  it('emits one row per value plus one per interaction (never pairwise)', () => {
    const rows = expandSpineToLedgerRows(spine)
    expect(rows.map(r => r.id)).toEqual([
      'metric-data-type:Integer', 'metric-data-type:HTML', 'object-type:derived metric', 'subtotal-x-hierarchy',
    ])
    expect(rows.find(r => r.id === 'subtotal-x-hierarchy').kind).toBe('interaction')
    expect(rows.find(r => r.id === 'object-type:derived metric').status).toBe('unconfirmed')
  })
})

describe('countSpineDimensionValues', () => {
  it('counts total dimension values', () => {
    expect(countSpineDimensionValues(spine)).toBe(3)
  })
})

describe('mergeOperatorOverrides', () => {
  it('adds a coordinate to platform_matrix and evicts it from excluded (later wins)', () => {
    const base = { platform_matrix: [], operator_overrides: { added: [], excluded: [{ token: 'X-Y', modes: ['authoring'] }] } }
    const merged = mergeOperatorOverrides(base, { added: [{ token: 'X-Y', modes: ['authoring'], def: 'z' }], excluded: [] })
    expect(merged.platform_matrix.map(t => t.token)).toContain('X-Y')
    expect(merged.operator_overrides.excluded.find(e => e.token === 'X-Y')).toBeUndefined()
  })
})
