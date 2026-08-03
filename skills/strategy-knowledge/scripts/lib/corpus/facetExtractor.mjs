import { FACET_REGISTRY } from '../article-schema/facetRegistry.mjs'

const RULES = Object.freeze({
  execution_planes: Object.freeze({
    client: ['library web', 'webstation', 'workstation', 'android', 'ios', 'client'],
    server: ['iserver', 'intelligence server', 'modeling service', 'server'],
    api: ['rest api', ' api ', '/api/'],
    data: ['dataset', 'warehouse', 'database'],
    integration: ['google drive', 'integration'],
  }),
  client_surfaces: Object.freeze({
    'library-web': ['library web', 'web library'],
    webstation: ['webstation'],
    'workstation-native': ['workstation native', 'workstation'],
    'workstation-embedded': ['workstation embedded'],
    'bi-web': ['bi web', 'biweb'],
    developer: ['developer'],
    ios: ['ios'],
    android: ['android'],
  }),
  product_objects: Object.freeze(Object.fromEntries(FACET_REGISTRY.product_objects.map(value => [value, [value]]))),
  quality_dimensions: Object.freeze({
    functional: ['functional'], e2e: ['end-to-end', 'e2e'], regression: ['regression'],
    recovery: ['recovery', 'retry'], compatibility: ['compatibility', 'version gate'], upgrade: ['upgrade'],
    performance: ['performance'], security: ['security', 'privilege'], i18n: ['i18n', 'localization'],
    accessibility: ['accessibility', 'a11y'], stability: ['stability'],
  }),
})

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const findMention = (text, alias) => {
  const match = new RegExp(`\\b${escapeRegex(alias.trim()).replace(/\\ /g, '\\s+')}\\b`, 'i').exec(text)
  return match ? { start: match.index, end: match.index + match[0].length, text: match[0] } : null
}

const extractFamily = (text, field, rules) => Object.entries(rules).flatMap(([value, aliases]) => {
  const mention = aliases.map(alias => findMention(text, alias)).find(Boolean)
  return mention ? [{ field, value, ...mention }] : []
})

const backendRules = registry => Object.fromEntries(registry.components.map(component => (
  [component.id, [component.id, ...(component.aliases ?? [])]]
)))

const uniqueSorted = values => [...new Set(values)].sort()

const unmappedServices = (text, mappedSpans) => {
  const mapped = new Set(mappedSpans.filter(span => span.field === 'backend_components')
    .map(span => span.text.toLowerCase()))
  const matches = [...text.matchAll(/\b[A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,2}\s+Service\b/g)]
    .map(match => match[0])
    .filter(value => !mapped.has(value.toLowerCase()))
  return [...new Set(matches)]
}

export function extractFacets({ text = '', sourceArtifactKinds = [], backendRegistry }) {
  const spans = [
    ...extractFamily(text, 'execution_planes', RULES.execution_planes),
    ...extractFamily(text, 'client_surfaces', RULES.client_surfaces),
    ...extractFamily(text, 'backend_components', backendRules(backendRegistry)),
    ...extractFamily(text, 'product_objects', RULES.product_objects),
    ...extractFamily(text, 'quality_dimensions', RULES.quality_dimensions),
  ].sort((left, right) => left.start - right.start || left.field.localeCompare(right.field))
  const facets = Object.fromEntries([
    'execution_planes', 'client_surfaces', 'backend_components', 'product_objects', 'quality_dimensions',
  ].map(field => [field, uniqueSorted(spans.filter(span => span.field === field).map(span => span.value))]))
  return {
    facets: { ...facets, source_artifact_kinds: uniqueSorted(sourceArtifactKinds) },
    evidence_spans: spans,
    unmapped_mentions: unmappedServices(text, spans),
  }
}
