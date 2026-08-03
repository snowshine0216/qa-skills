export const FACET_REGISTRY = Object.freeze({
  execution_planes: Object.freeze(['client', 'server', 'api', 'data', 'integration']),
  client_surfaces: Object.freeze([
    'library-web',
    'webstation',
    'workstation-native',
    'workstation-embedded',
    'bi-web',
    'developer',
    'ios',
    'android',
  ]),
  product_objects: Object.freeze([
    'report',
    'document',
    'dashboard',
    'dossier',
    'bot',
    'application',
    'dataset',
    'cube',
    'model',
    'prompt',
    'filter',
    'selector',
    'metric',
    'attribute',
    'subscription',
    'export',
    'visualization',
    'hyperlink',
  ]),
  quality_dimensions: Object.freeze([
    'functional',
    'e2e',
    'regression',
    'recovery',
    'compatibility',
    'upgrade',
    'performance',
    'security',
    'i18n',
    'accessibility',
    'stability',
  ]),
  source_artifact_kinds: Object.freeze([
    'confluence-page',
    'qa-summary',
    'qa-plan',
    'xmind',
    'xmindmark',
    'normalized-plan',
    'coverage-obligations',
    'image',
    'document-file',
    'other-attachment',
  ]),
})

const valuesOf = value => Array.isArray(value) ? value : []

const unknownValueErrors = (field, values, allowed) => valuesOf(values)
  .filter(value => !allowed.includes(value))
  .map(value => `${field} contains unknown value "${value}"`)

export function validateFacets(facets, backendRegistry) {
  const errors = [
    ...unknownValueErrors('execution_planes', facets?.execution_planes, FACET_REGISTRY.execution_planes),
    ...unknownValueErrors('client_surfaces', facets?.client_surfaces, FACET_REGISTRY.client_surfaces),
    ...unknownValueErrors(
      'backend_components',
      facets?.backend_components,
      backendRegistry.components.map(component => component.id),
    ),
    ...unknownValueErrors('product_objects', facets?.product_objects, FACET_REGISTRY.product_objects),
    ...unknownValueErrors('quality_dimensions', facets?.quality_dimensions, FACET_REGISTRY.quality_dimensions),
    ...unknownValueErrors(
      'source_artifact_kinds',
      facets?.source_artifact_kinds,
      FACET_REGISTRY.source_artifact_kinds,
    ),
  ]
  return { valid: errors.length === 0, errors }
}

