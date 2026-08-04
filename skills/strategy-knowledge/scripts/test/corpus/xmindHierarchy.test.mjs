import { describe, expect, it } from 'vitest'
import { snapshotGlossary } from '../../lib/corpus/glossary.mjs'
import { buildXmindForest, deriveLeafProjection } from '../../lib/corpus/xmindHierarchy.mjs'

const glossary = expansion => snapshotGlossary({
  schema_version: 1,
  entries: [{ entry_id: 'company-abbreviation-dda', abbreviation: 'DDA', expansion, version: 1, status: 'active' }],
})
const attachments = [
  { attachment_id: 'a1', attachment_version: 2, title: 'First.xmind', source_sha256: 'source-1', derived_sha256: 'derived-1', content: 'Document one\n- DDA path\n    - first leaf\n    - second leaf' },
  { attachment_id: 'a2', attachment_version: 1, title: 'Second.xmind', source_sha256: 'source-2', derived_sha256: 'derived-2', content: 'Document two\n- DDA path\n    - first leaf' },
]

describe('XMind hierarchy and terminal projection', () => {
  it('preserves the attachment forest, sibling order, raw labels, and terminal-only leaves', () => {
    const hierarchy = buildXmindForest({ page: { page_id: '42', feature_key: 'BCIN-42' }, attachments, glossarySnapshot: glossary('Direct Data Access') })
    const leaves = deriveLeafProjection(hierarchy)

    expect(hierarchy.roots).toHaveLength(2)
    expect(hierarchy.roots.map(root => root.attachment_id)).toEqual(['a1', 'a2'])
    expect(hierarchy.nodes.filter(node => node.parent_id === hierarchy.roots[0].node_id).map(node => node.raw_text)).toEqual(['DDA path'])
    expect(hierarchy.nodes.filter(node => node.raw_path.endsWith('first leaf'))).toHaveLength(2)
    expect(leaves.map(leaf => leaf.raw_path)).toEqual([
      'First.xmind > DDA path > first leaf', 'First.xmind > DDA path > second leaf',
      'Second.xmind > DDA path > first leaf',
    ])
    expect(leaves.every(leaf => leaf.expanded_path.includes('DDA (Direct Data Access) path'))).toBe(true)
    expect(leaves.some(leaf => leaf.raw_path === 'First.xmind')).toBe(false)
  })

  it('keeps node and leaf identities stable when glossary expansion changes', () => {
    const first = buildXmindForest({ page: { page_id: '42' }, attachments, glossarySnapshot: glossary('Direct Data Access') })
    const second = buildXmindForest({ page: { page_id: '42' }, attachments, glossarySnapshot: glossary('Different expansion') })
    expect(second.nodes.map(node => node.node_id)).toEqual(first.nodes.map(node => node.node_id))
    expect(deriveLeafProjection(second).map(leaf => leaf.id)).toEqual(deriveLeafProjection(first).map(leaf => leaf.id))
    expect(second.nodes.map(node => node.expanded_text)).not.toEqual(first.nodes.map(node => node.expanded_text))
  })
})
