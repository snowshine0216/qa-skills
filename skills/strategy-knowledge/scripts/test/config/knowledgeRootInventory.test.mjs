import { describe, expect, it } from 'vitest'
import { assessKnowledgeRootMigration } from '../../lib/config/knowledgeRootInventory.mjs'

const entries = Object.freeze([
  Object.freeze({
    legacy_path: 'skills/strategy-knowledge/knowledge/domain/example.md',
    canonical_path: 'knowledge/domain/example.md',
    expected_sha256: 'abc123',
  }),
])

describe('knowledgeRootInventory', () => {
  it('accepts a digest-preserving move into the canonical root', () => {
    const result = assessKnowledgeRootMigration({
      entries,
      legacyInventory: {},
      canonicalInventory: { 'knowledge/domain/example.md': 'abc123' },
    })

    expect(result).toEqual({
      valid: true,
      checked: 1,
      missing_canonical: [],
      digest_mismatches: [],
      legacy_remaining: [],
    })
  })

  it('reports a missing canonical destination', () => {
    const result = assessKnowledgeRootMigration({
      entries,
      legacyInventory: {},
      canonicalInventory: {},
    })

    expect(result.valid).toBe(false)
    expect(result.missing_canonical).toEqual(['knowledge/domain/example.md'])
  })

  it('reports changed bytes and a legacy duplicate', () => {
    const result = assessKnowledgeRootMigration({
      entries,
      legacyInventory: {
        'skills/strategy-knowledge/knowledge/domain/example.md': 'abc123',
      },
      canonicalInventory: { 'knowledge/domain/example.md': 'different' },
    })

    expect(result.valid).toBe(false)
    expect(result.digest_mismatches).toEqual([
      {
        path: 'knowledge/domain/example.md',
        expected_sha256: 'abc123',
        actual_sha256: 'different',
      },
    ])
    expect(result.legacy_remaining).toEqual([
      'skills/strategy-knowledge/knowledge/domain/example.md',
    ])
  })
})
