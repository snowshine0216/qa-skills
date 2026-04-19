import { readFile, stat, writeFile, mkdir, chmod, rename } from 'node:fs/promises'
import { dirname } from 'node:path'

export const REGISTRY_VERSION = 1

export function emptyRegistry() {
  return { version: REGISTRY_VERSION, default_profile: null, profiles: {} }
}

export function parseRegistry(raw) {
  if (!raw || typeof raw !== 'object') return emptyRegistry()
  const base = emptyRegistry()
  return {
    version: typeof raw.version === 'number' ? raw.version : base.version,
    default_profile:
      typeof raw.default_profile === 'string' ? raw.default_profile : base.default_profile,
    profiles: raw.profiles && typeof raw.profiles === 'object' ? { ...raw.profiles } : {},
  }
}

export function upsertProfile(registry, name, fields, updatedAt) {
  const existing = registry.profiles[name] || {}
  const nextProfile = { ...existing, ...fields, updated_at: updatedAt }
  return {
    ...registry,
    profiles: { ...registry.profiles, [name]: nextProfile },
  }
}

export function deleteProfile(registry, name) {
  if (!Object.prototype.hasOwnProperty.call(registry.profiles, name)) return registry
  const { [name]: _omit, ...rest } = registry.profiles
  return {
    ...registry,
    default_profile: registry.default_profile === name ? null : registry.default_profile,
    profiles: rest,
  }
}

export function resolveDefaultProfile(registry, cliDefault) {
  if (cliDefault) return cliDefault
  return registry.default_profile || null
}

export function mergeProfileWithOverrides(profile, overrides) {
  if (!overrides || typeof overrides !== 'object') return { ...profile }
  const keys = Object.keys(overrides)
  if (keys.length === 0) return { ...profile }
  return { ...profile, ...overrides }
}

export const REQUIRED_PROFILE_FIELDS = Object.freeze([
  'role', 'url', 'username', 'password', 'project', 'target_path',
])

export function missingRequiredFields(profile) {
  const p = profile || {}
  return REQUIRED_PROFILE_FIELDS.filter((f) => {
    const v = p[f]
    return typeof v !== 'string' || v.length === 0
  })
}

const CONFLICTABLE_FIELDS = ['url', 'username', 'password', 'project', 'target_path']

export function detectConflicts(registryProfile, runtimeProfile) {
  const reg = registryProfile || {}
  const run = runtimeProfile || {}
  return CONFLICTABLE_FIELDS.flatMap((field) => {
    const regVal = reg[field]
    const runVal = run[field]
    if (typeof regVal !== 'string' || regVal.length === 0) return []
    if (typeof runVal !== 'string' || runVal.length === 0) return []
    if (regVal === runVal) return []
    return [{ field, registry_value: regVal, runtime_value: runVal }]
  })
}

export async function loadRegistry(path) {
  if (!path) return emptyRegistry()
  try {
    await stat(path)
  } catch {
    return emptyRegistry()
  }
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return emptyRegistry()
  }
  try {
    return parseRegistry(JSON.parse(text))
  } catch {
    return emptyRegistry()
  }
}

export async function saveRegistry(path, registry) {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700)
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(registry, null, 2), { mode: 0o600 })
  await chmod(tmp, 0o600)
  await rename(tmp, path)
}
