import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_BACKEND_COMPONENT_REGISTRY_PATH = resolve(__dirname, '../../../config/backend-components.json')

const normalizeMention = value => String(value ?? '').trim().toLowerCase()
const SUPPORTED_STATUSES = Object.freeze(['active', 'planned', 'deprecated'])

const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

export function validateBackendComponentRegistry(registry) {
  const components = Array.isArray(registry?.components) ? registry.components : []
  const ids = components.map(component => component.id)
  const errors = []
  if (components.length === 0 || ids.some(id => !id) || new Set(ids).size !== ids.length) {
    errors.push('component IDs must be non-empty and unique')
  }
  for (const component of components) {
    if (!SUPPORTED_STATUSES.includes(component.status)) {
      errors.push(`component "${component.id}" has unsupported status "${component.status}"`)
    }
  }
  const ownersByAlias = components.reduce((owners, component) => {
    const mentions = new Set([component.id, ...(component.aliases ?? [])].map(normalizeMention))
    for (const mention of mentions) {
      owners.set(mention, new Set([...(owners.get(mention) ?? []), component.id]))
    }
    return owners
  }, new Map())
  for (const [alias, owners] of ownersByAlias) {
    if (owners.size > 1) errors.push(`backend alias "${alias}" is assigned to multiple components`)
  }
  return { valid: errors.length === 0, errors }
}

export function loadBackendComponentRegistry(configPath = DEFAULT_BACKEND_COMPONENT_REGISTRY_PATH) {
  const registry = JSON.parse(readFileSync(resolve(configPath), 'utf8'))
  const validation = validateBackendComponentRegistry(registry)
  if (!validation.valid) {
    throw new Error(`Invalid backend component registry: ${validation.errors.join('; ')}`)
  }
  return deepFreeze(registry)
}

export function normalizeBackendComponentMentions(mentions, registry) {
  const rows = Array.isArray(mentions) ? mentions : []
  const aliasToId = new Map(registry.components.flatMap(component => (
    [component.id, ...(component.aliases ?? [])]
      .map(alias => [normalizeMention(alias), component.id])
  )))
  const matchedIds = new Set(rows.map(normalizeMention).map(value => aliasToId.get(value)).filter(Boolean))
  const backendComponents = registry.components
    .map(component => component.id)
    .filter(id => matchedIds.has(id))
  const unmapped = rows
    .filter(value => !aliasToId.has(normalizeMention(value)))
    .filter((value, index, all) => all.findIndex(candidate => normalizeMention(candidate) === normalizeMention(value)) === index)
  return { backend_components: backendComponents, unmapped_component_mentions: unmapped }
}
