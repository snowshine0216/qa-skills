import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_SOURCE_REGISTRY_PATH = resolve(__dirname, '../../../config/confluence-sources.json')

const POSITIVE_SYNC_FIELDS = Object.freeze([
  'page_workers',
  'attachment_workers',
  'xmind_workers',
  'max_attempts',
  'initial_backoff_ms',
  'max_backoff_ms',
])

const isPositiveInteger = value => Number.isInteger(value) && value > 0

const hasValidPattern = value => {
  if (typeof value !== 'string' || value.length === 0) return false
  try {
    new RegExp(value)
    return true
  } catch {
    return false
  }
}

const CREDENTIAL_FIELD_PATTERN = /(token|password|secret|credential|api[_-]?key)/i

const credentialFields = (value, prefix = '') => {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, nested]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return CREDENTIAL_FIELD_PATTERN.test(key)
      ? [path]
      : credentialFields(nested, path)
  }).sort((left, right) => (
    left.split('.').length - right.split('.').length || left.localeCompare(right)
  ))
}

const validateSource = source => {
  const id = String(source?.id ?? '<missing>')
  const errors = []
  if (!/^\d+$/.test(String(source?.root_page_id ?? ''))) {
    errors.push(`source "${id}" root_page_id must contain digits only`)
  }
  for (const field of ['release_folder_pattern', 'feature_page_pattern']) {
    if (!hasValidPattern(source?.[field])) {
      errors.push(`source "${id}" ${field} is not a valid regular expression`)
    }
  }
  for (const field of POSITIVE_SYNC_FIELDS) {
    if (!isPositiveInteger(source?.sync?.[field])) {
      errors.push(`source "${id}" sync.${field} must be a positive integer`)
    }
  }
  for (const field of credentialFields(source)) {
    errors.push(`source "${id}" contains forbidden credential field "${field}"`)
  }
  return errors
}

export function validateSourceRegistry(registry) {
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return { valid: false, errors: ['source registry must be an object'] }
  }
  const sources = Array.isArray(registry.sources) ? registry.sources : []
  const errors = []
  const ids = sources.map(source => String(source?.id ?? ''))
  if (!ids.includes(registry.default_source)) {
    errors.push(`default_source "${registry.default_source}" does not match a configured source`)
  }
  const seen = new Set()
  for (const id of ids) {
    if (seen.has(id)) errors.push(`sources contains duplicate id "${id}"`)
    seen.add(id)
  }
  for (const source of sources) errors.push(...validateSource(source))
  return { valid: errors.length === 0, errors }
}

const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

export function loadSourceRegistry(configPath = DEFAULT_SOURCE_REGISTRY_PATH) {
  const registry = JSON.parse(readFileSync(resolve(configPath), 'utf8'))
  const validation = validateSourceRegistry(registry)
  if (!validation.valid) throw new Error(`Invalid source registry: ${validation.errors.join('; ')}`)
  return deepFreeze(registry)
}

export function resolveSource(registry, sourceId) {
  const validation = validateSourceRegistry(registry)
  if (!validation.valid) throw new Error(`Invalid source registry: ${validation.errors.join('; ')}`)
  const resolvedId = sourceId ?? registry.default_source
  const source = registry.sources.find(candidate => candidate.id === resolvedId)
  if (!source) throw new Error(`Unknown source "${resolvedId}"`)
  return source
}
