import { FACET_REGISTRY } from './facetRegistry.mjs'

export const FACET_FIELDS = Object.freeze([
  'execution_planes', 'client_surfaces', 'backend_components',
  'product_objects', 'quality_dimensions', 'source_artifact_kinds',
])

const strings = value => Array.isArray(value) ? [...new Set(value.map(String))].sort() : []

export const facetsFromFrontmatter = frontmatter => Object.fromEntries(
  FACET_FIELDS.map(field => [field, strings(frontmatter?.[field])]),
)

export const hasStructuredFacets = facets => FACET_FIELDS.some(field => facets[field].length > 0)

export const knownSourceArtifactKinds = () => [...FACET_REGISTRY.source_artifact_kinds]
