// Pure-predicate tests for the Item 3.6 fusion guard (ADR 0025 incident note).
// Commit d65b4497 fused knowledge/domain/capability-matrix-advanced-sort.md — a
// hand-curated, single-capability trust boundary — into three unrelated feature
// narratives and flipped it to status: reviewed. isCapabilityMatrixEntry is the
// one predicate every merge/fuse/promote selection site must consult so that
// cannot happen again through any path.
import { describe, it, expect } from 'vitest'
import { isCapabilityMatrixEntry, formatPromoteSkipMessage } from '../../lib/capability-guard/capabilityMatrixGuard.mjs'

describe('isCapabilityMatrixEntry', () => {
  it('returns true when tags include capability-matrix', () => {
    expect(isCapabilityMatrixEntry({ tags: ['capability-matrix', 'advanced-sort'] })).toBe(true)
  })

  it('returns false when tags do not include capability-matrix', () => {
    expect(isCapabilityMatrixEntry({ tags: ['banner', 'schedule'] })).toBe(false)
  })

  it('is case-insensitive and trims whitespace on the tag value', () => {
    expect(isCapabilityMatrixEntry({ tags: [' Capability-Matrix '] })).toBe(true)
  })

  it('returns false for null/undefined entries and entries with no tags', () => {
    expect(isCapabilityMatrixEntry(null)).toBe(false)
    expect(isCapabilityMatrixEntry(undefined)).toBe(false)
    expect(isCapabilityMatrixEntry({})).toBe(false)
    expect(isCapabilityMatrixEntry({ tags: null })).toBe(false)
  })

  it('returns false when tags is a non-array (malformed frontmatter)', () => {
    expect(isCapabilityMatrixEntry({ tags: 'capability-matrix' })).toBe(false)
  })
})

describe('formatPromoteSkipMessage', () => {
  it('formats the exact PROMOTE_SKIP_CAPABILITY_MATRIX line using body_path when present', () => {
    const msg = formatPromoteSkipMessage({
      type: 'domain', slug: 'capability-matrix-advanced-sort',
      body_path: 'domain/capability-matrix-advanced-sort.md',
    })
    expect(msg).toBe(
      'PROMOTE_SKIP_CAPABILITY_MATRIX: domain/capability-matrix-advanced-sort.md is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)'
    )
  })

  it('falls back to type/slug.md when body_path is absent', () => {
    const msg = formatPromoteSkipMessage({ type: 'domain', slug: 'capability-matrix-advanced-sort' })
    expect(msg).toBe(
      'PROMOTE_SKIP_CAPABILITY_MATRIX: domain/capability-matrix-advanced-sort.md is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)'
    )
  })
})
