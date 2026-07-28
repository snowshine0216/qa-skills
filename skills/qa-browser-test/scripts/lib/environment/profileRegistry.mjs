import { readFile, stat, writeFile, mkdir, chmod, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

export const REGISTRY_VERSION = 1

// The registry's default on-disk home. One spelling for what was four: the
// --profile-registry fallback in environment/envParserCli.mjs and three sites
// inside pipeline/stageDispatch.mjs's main (the --profiles-list verb, the
// --profiles-delete verb, and the stage-opts default) each rebuilt this same
// three-segment join by hand, so relocating the registry meant finding all four.
export function defaultProfileRegistryPath() {
  return join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
}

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
  'role', 'project', 'target_path',
])

function hasNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

export function missingRequiredFields(profile) {
  const p = profile || {}
  const missing = REQUIRED_PROFILE_FIELDS.filter((field) => !hasNonEmptyString(p[field]))

  if (!hasNonEmptyString(p.url) && !hasNonEmptyString(p.url_slot)) {
    missing.push('url')
  }
  if (!hasNonEmptyString(p.user_slot)) {
    if (!hasNonEmptyString(p.username)) missing.push('username')
    if (!hasNonEmptyString(p.password)) missing.push('password')
  }

  return missing
}

const DIRECT_CONFLICTABLE_FIELDS = ['project', 'target_path']

function detectFieldConflict(reg, run, field) {
  const regVal = reg[field]
  const runVal = run[field]
  if (!hasNonEmptyString(regVal)) return []
  if (!hasNonEmptyString(runVal)) return []
  if (regVal === runVal) return []
  return [{ field, registry_value: regVal, runtime_value: runVal }]
}

export function detectConflicts(registryProfile, runtimeProfile) {
  const reg = registryProfile || {}
  const run = runtimeProfile || {}
  const conflicts = DIRECT_CONFLICTABLE_FIELDS.flatMap((field) => detectFieldConflict(reg, run, field))

  if (hasNonEmptyString(reg.url) && hasNonEmptyString(run.url)) {
    conflicts.push(...detectFieldConflict(reg, run, 'url'))
  } else if (hasNonEmptyString(reg.url_slot) && hasNonEmptyString(run.url_slot)) {
    conflicts.push(...detectFieldConflict(reg, run, 'url_slot'))
  }

  if (hasNonEmptyString(reg.user_slot) && hasNonEmptyString(run.user_slot)) {
    conflicts.push(...detectFieldConflict(reg, run, 'user_slot'))
  } else if (
    hasNonEmptyString(reg.username) && hasNonEmptyString(reg.password) &&
    hasNonEmptyString(run.username) && hasNonEmptyString(run.password)
  ) {
    conflicts.push(...detectFieldConflict(reg, run, 'username'))
    conflicts.push(...detectFieldConflict(reg, run, 'password'))
  }

  return conflicts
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
