import { describe, it, expect } from 'vitest'
import { resolveKnowledgeDir, capabilityArticleCandidatePath, resolveCapabilitySlug } from '../../lib/capability/capabilitySlugResolution.mjs'

// Focused pin of the physical-home import surface (spineResolverInputs.test.mjs
// already exercises the full behavior, including resolveCapabilityMatrixPaths,
// via the facade re-export).
describe('capabilitySlugResolution (leaf module)', () => {
  it('resolveKnowledgeDir honors KNOWLEDGE_DIR override', () => {
    expect(resolveKnowledgeDir({ KNOWLEDGE_DIR: '/tmp/kd' })).toBe('/tmp/kd')
  })

  it('capabilityArticleCandidatePath returns null for no slug, else knowledge/domain/<slug>.md', () => {
    expect(capabilityArticleCandidatePath(null, '/kd')).toBeNull()
    expect(capabilityArticleCandidatePath('advanced-sort', '/kd')).toMatch(/domain\/advanced-sort\.md$/)
  })

  it('resolveCapabilitySlug gates off when capability_applicability is not required', () => {
    const result = resolveCapabilitySlug({ decision: { capability_applicability: 'not-applicable', feature_type: 'net-new' }, parityMapEntry: null })
    expect(result.slug).toBeNull()
    expect(result.reason).toMatch(/capability lane not required/)
  })

  it('resolveCapabilitySlug returns the mapped slug when required and associated', () => {
    const decision = { capability_applicability: 'required', feature_type: 'parity-port', legacy_reference: 'X' }
    const parityMapEntry = { capability_matrix: 'advanced-sort', legacy_reference: 'X' }
    const result = resolveCapabilitySlug({ decision, parityMapEntry })
    expect(result).toEqual({ slug: 'advanced-sort', reason: null })
  })
})
