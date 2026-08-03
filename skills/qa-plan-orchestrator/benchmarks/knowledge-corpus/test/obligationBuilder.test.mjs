import { describe, expect, it } from 'vitest'
import { buildCoverageObligations } from '../lib/obligationBuilder.mjs'

describe('buildCoverageObligations', () => {
  it('creates stable obligations and preserves Iterates values', () => {
    const leaves = [{
      id: 'export-format',
      path: 'Export > format',
      text: 'format',
      iterates: [{ dimension: 'format', values: ['Excel', 'CSV'] }],
    }]
    expect(buildCoverageObligations(leaves, { 'export-format': 'Export each format' })).toEqual([{
      obligation_id: 'O-EXPORT-FORMAT',
      source_leaf_id: 'export-format',
      source_path: 'Export > format',
      statement: 'Export each format',
      iterates: [{ dimension: 'format', values: ['Excel', 'CSV'] }],
    }])
  })
})
