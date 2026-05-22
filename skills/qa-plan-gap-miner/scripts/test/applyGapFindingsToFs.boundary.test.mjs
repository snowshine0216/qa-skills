// Defense-in-depth: applier verifies every write path resolves inside
// knowledge/cross_functional/ before calling writeFileSync. The pattern_id regex
// in phase2Transformer.mjs is the primary defense; this asserts we cannot
// arbitrary-fs-write even if a bug in the transformer let a hostile path through.
import { describe, it, expect } from 'vitest'
import { assertPathWithinKnowledgeBase } from '../lib/applyGapFindingsToFs.mjs'

describe('assertPathWithinKnowledgeBase (path traversal guard)', () => {
  const repoRoot = '/repo'
  const knowledgeBase = '/repo/knowledge/cross_functional'

  it('accepts a canonical article path', () => {
    expect(() => assertPathWithinKnowledgeBase('/repo/knowledge/cross_functional/xf_foo.md', knowledgeBase))
      .not.toThrow()
  })

  it('rejects an absolute path outside the repo', () => {
    expect(() => assertPathWithinKnowledgeBase('/etc/passwd', knowledgeBase))
      .toThrow(/outside knowledge base/i)
  })

  it('rejects a path that escapes via .. segments resolved upstream', () => {
    // Even an already-resolved path that lands outside must be rejected.
    expect(() => assertPathWithinKnowledgeBase('/repo/etc/passwd', knowledgeBase))
      .toThrow(/outside knowledge base/i)
  })

  it('rejects a sibling-directory escape (prefix collision)', () => {
    // '/repo/knowledge/cross_functional_evil/foo.md' starts with the same prefix
    // string but is NOT a child — the check must use a path separator boundary.
    expect(() => assertPathWithinKnowledgeBase('/repo/knowledge/cross_functional_evil/foo.md', knowledgeBase))
      .toThrow(/outside knowledge base/i)
  })

  it('rejects the knowledge base path itself (not a file)', () => {
    // Writing to the directory path itself is nonsense; reject defensively.
    expect(() => assertPathWithinKnowledgeBase(knowledgeBase, knowledgeBase))
      .toThrow(/outside knowledge base/i)
  })

  it('accepts a nested subdirectory article', () => {
    expect(() => assertPathWithinKnowledgeBase('/repo/knowledge/cross_functional/subdir/xf_bar.md', knowledgeBase))
      .not.toThrow()
  })
})
