import { FACET_REGISTRY } from './facetRegistry.mjs'

const FAMILY_PROJECTIONS = Object.freeze([
  Object.freeze({ field: 'execution_planes', prefix: 'plane', allowed: FACET_REGISTRY.execution_planes }),
  Object.freeze({ field: 'client_surfaces', prefix: 'surface', allowed: FACET_REGISTRY.client_surfaces }),
  Object.freeze({ field: 'backend_components', prefix: 'backend' }),
  Object.freeze({ field: 'product_objects', prefix: 'object', allowed: FACET_REGISTRY.product_objects }),
  Object.freeze({ field: 'quality_dimensions', prefix: 'quality', allowed: FACET_REGISTRY.quality_dimensions }),
  Object.freeze({
    field: 'source_artifact_kinds',
    prefix: 'artifact',
    allowed: FACET_REGISTRY.source_artifact_kinds,
  }),
])

const normalizedValues = value => [...new Set(Array.isArray(value) ? value : [])].sort()

export function projectFacetTags(facets) {
  return FAMILY_PROJECTIONS.flatMap(({ field, prefix }) => (
    normalizedValues(facets?.[field]).map(value => `${prefix}:${value}`)
  ))
}

export function isValidProjectedTag(tag, backendRegistry) {
  const [prefix, ...parts] = String(tag ?? '').trim().toLowerCase().split(':')
  const value = parts.join(':')
  if (!value) return false
  const family = FAMILY_PROJECTIONS.find(candidate => candidate.prefix === prefix)
  if (!family) return false
  const allowed = family.prefix === 'backend'
    ? backendRegistry.components.map(component => component.id)
    : family.allowed
  return allowed.includes(value)
}

