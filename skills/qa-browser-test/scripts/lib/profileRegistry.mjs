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
