import { createHash } from 'node:crypto'
import { projectFacetTags } from '../article-schema/tagProjection.mjs'

const canonical = value => {
  if (Array.isArray(value)) return value.map(canonical)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
}
const digest = value => `sha256:${createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')}`
const slugify = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function buildProposal({
  source, snapshotId, classification, facets, body, availableAt,
  facetEvidence = [], unmappedMentions = [],
}) {
  const articleType = classification.class === 'feature-supporting-material' ? 'operational' : 'domain'
  const semanticDigest = digest({ type: articleType, title: source.title, facets, body })
  const proposalDigest = digest({ source_artifact_id: source.artifact_id, semantic_digest: semanticDigest })
  return {
    schema_version: 1,
    proposal_id: `proposal:${proposalDigest.slice(7)}`,
    semantic_digest: semanticDigest,
    proposal_digest: proposalDigest,
    source_snapshot: snapshotId,
    source,
    classification,
    facet_evidence: canonical(facetEvidence),
    unmapped_mentions: [...new Set(unmappedMentions)].sort(),
    article: {
      type: articleType,
      slug: slugify(source.title),
      title: source.title,
      status: 'staging',
      available_at: availableAt,
      body_path: source.body_path,
      body_preview: String(body).slice(0, 2000),
      facets: canonical(facets),
      compatibility_tags: projectFacetTags(facets),
    },
  }
}
