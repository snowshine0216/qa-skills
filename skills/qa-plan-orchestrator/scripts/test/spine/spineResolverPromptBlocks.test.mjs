import { describe, it, expect } from 'vitest'
import { selectedSiblingArtifactAbsolutePaths, siblingPlansBlock, capabilityBlock } from '../../lib/spine/spineResolverPromptBlocks.mjs'

// Focused pin of the physical-home import surface (spineResolverInputs.test.mjs
// already exercises full prompt-assembly behavior via buildSpineResolverPrompt).
describe('spineResolverPromptBlocks (leaf module)', () => {
  it('selectedSiblingArtifactAbsolutePaths degrades to [] for a null manifest', () => {
    expect(selectedSiblingArtifactAbsolutePaths(null, '/repo')).toEqual([])
  })

  it('selectedSiblingArtifactAbsolutePaths returns only usable selected artifacts', () => {
    const manifest = {
      artifacts: [
        { artifact_id: 'a1', path: 'x/a1.md', status: 'usable' },
        { artifact_id: 'a2', path: 'x/a2.md', status: 'failed' },
      ],
      selected: [{ artifact_ids: ['a1', 'a2'] }],
    }
    expect(selectedSiblingArtifactAbsolutePaths(manifest, '/repo')).toEqual(['/repo/x/a1.md'])
  })

  it('siblingPlansBlock reports "no sibling plans" when nothing is selected', () => {
    const block = siblingPlansBlock({ featureId: 'F1', runDir: '/run', siblingManifest: null, repoRoot: '/repo' })
    expect(block.join(' ')).toMatch(/no sibling plans selected/)
  })

  it('capabilityBlock returns [] without a slug, else the citation-contract lines', () => {
    expect(capabilityBlock({ capabilityMatrixPaths: ['p.md'], capabilitySlug: null })).toEqual([])
    const block = capabilityBlock({ capabilityMatrixPaths: ['p.md'], capabilitySlug: 'advanced-sort' })
    expect(block.join(' ')).toMatch(/capability:advanced-sort#<stanza-id>/)
  })
})
