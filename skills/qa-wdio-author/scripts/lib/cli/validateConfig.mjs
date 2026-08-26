import { canonicalizeLibraryUrl } from './libraryUrl.mjs'

const present = (value) => String(value ?? '').trim()

function assertAliasMap(environments) {
  if (environments == null || typeof environments !== 'object' || Array.isArray(environments)) {
    throw new Error('environments must be an alias-to-URL object')
  }
}

export function validateEnvironments(environments) {
  assertAliasMap(environments)
  return Object.fromEntries(
    Object.entries(environments).map(([alias, url]) => {
      const key = present(alias)
      if (!key) throw new Error('environment alias must be non-empty')
      return [key, canonicalizeLibraryUrl(url)]
    }),
  )
}

export function validateDefaults(defaults, environments) {
  const alias = present(defaults?.default_env_alias)
  if (!alias) throw new Error('defaults.default_env_alias is required')
  if (!Object.hasOwn(environments, alias)) {
    throw new Error(`unknown default_env_alias: ${alias}`)
  }
  return { ...defaults, default_env_alias: alias }
}

export function validateAuthorConfig({ environments, defaults }) {
  const envMap = validateEnvironments(environments)
  return {
    environments: envMap,
    defaults: validateDefaults(defaults, envMap),
  }
}
