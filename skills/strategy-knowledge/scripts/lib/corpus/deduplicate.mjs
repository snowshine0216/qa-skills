const values = value => Array.isArray(value) ? value : []
const allFacetValues = facets => Object.values(facets ?? {}).flatMap(values)
const normalizedTitle = value => String(value ?? '').trim().toLowerCase()
const tokens = value => new Set(String(value ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? [])

const similarity = (left, right) => {
  const a = tokens(left)
  const b = tokens(right)
  if (a.size === 0 || b.size === 0) return 0
  const overlap = [...a].filter(value => b.has(value)).length
  return overlap / new Set([...a, ...b]).size
}

const facetKey = facets => allFacetValues(facets).sort().join('|')

export function compareProposal(proposal, entries) {
  if (allFacetValues(proposal.article.facets).length === 0) {
    return { kind: 'needs-review', reason: 'proposal has no mapped facets' }
  }
  const sourceMatch = entries.find(entry => values(entry.source_artifacts).includes(proposal.source.artifact_id))
  if (sourceMatch?.semantic_digest === proposal.semantic_digest) {
    return { kind: 'duplicate', reason: 'same source lineage and semantic digest', match: sourceMatch.body_path }
  }
  if (sourceMatch) return { kind: 'supersede', reason: 'same source lineage has changed', match: sourceMatch.body_path }
  const sameTitle = entries.find(entry => (
    normalizedTitle(entry.title) === normalizedTitle(proposal.article.title)
    && facetKey(entry.facets) === facetKey(proposal.article.facets)
  ))
  if (sameTitle) return { kind: 'conflict', reason: 'same title and facets have divergent content', match: sameTitle.body_path }
  const merge = entries.find(entry => similarity(entry.search_text, proposal.article.body_preview) >= 0.75)
  if (merge) return { kind: 'merge', reason: 'high content similarity', match: merge.body_path }
  return { kind: 'new', reason: 'no live lineage, facet, or content match' }
}
