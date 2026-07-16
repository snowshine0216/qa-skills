// Confluence read-client credential resolution (spec §6, plan Task 7).
// Precedence: complete env/.env tuple (origin 'env') first, else one complete
// active profile from ~/.confluence-cli/config.json (origin 'cli-profile').
// Incomplete tuples are never mixed across origins — each source is
// validated as complete-or-absent independently, so a partial env tuple can
// never borrow a field from the CLI profile or vice versa.
import { readFileSync as defaultReadFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getConfluenceConfig } from '../env.mjs'

export const DEFAULT_API_PATH = '/wiki/rest/api'

// Pure given its inputs: env-tuple resolution never throws out of this
// helper — an incomplete tuple resolves to null so the caller falls through
// to the CLI-profile origin instead of surfacing a hard error.
function resolveFromEnv(envConfig) {
  try {
    const config = getConfluenceConfig(envConfig)
    const base = { origin: 'env', baseUrl: config.baseUrl, apiPath: DEFAULT_API_PATH, authType: config.authType, token: config.token }
    return config.authType === 'bearer' ? base : { ...base, email: config.email }
  } catch {
    return null
  }
}

function defaultCliConfigPath() {
  return join(homedir(), '.confluence-cli', 'config.json')
}

// I/O edge (injected reader): never throws — a missing/unparsable file
// resolves to null, same "absent, not partial" treatment as an env miss.
function readCliConfig(cliConfigPath, readFileSyncImpl) {
  try {
    return JSON.parse(readFileSyncImpl(cliConfigPath, 'utf8'))
  } catch {
    return null
  }
}

// Pure: a profile is usable only when every field its authType requires is
// present — mirrors getConfluenceConfig's "complete tuple" rule for the CLI
// profile shape (protocol/domain/apiPath/authType/email/token).
function isCompleteCliProfile(profile) {
  if (!profile) return false
  const { protocol, domain, apiPath, token } = profile
  const authType = profile.authType || 'basic'
  if (!protocol || !domain || !apiPath || !token) return false
  if (authType !== 'bearer' && !profile.email) return false
  return true
}

function resolveFromCliProfile(cliConfigPath, profileName, readFileSyncImpl) {
  const parsed = readCliConfig(cliConfigPath, readFileSyncImpl)
  const name = profileName || parsed?.activeProfile
  const profile = parsed?.profiles?.[name]
  if (!isCompleteCliProfile(profile)) return null
  const authType = profile.authType || 'basic'
  const baseUrl = `${profile.protocol}://${profile.domain}`
  const base = { origin: 'cli-profile', baseUrl, apiPath: profile.apiPath, authType, token: profile.token }
  return authType === 'bearer' ? base : { ...base, email: profile.email }
}

export function resolveConfluenceReadConfig({
  envConfig = {},
  cliConfigPath = defaultCliConfigPath(),
  profileName,
  readFileSyncImpl = defaultReadFileSync,
} = {}) {
  const fromEnv = resolveFromEnv(envConfig)
  if (fromEnv) return fromEnv

  const fromCli = resolveFromCliProfile(cliConfigPath, profileName, readFileSyncImpl)
  if (fromCli) return fromCli

  throw new Error(
    `No complete Confluence read-client credentials found: env tuple incomplete ` +
    `(CONFLUENCE_BASE_URL/CONFLUENCE_EMAIL|CONFLUENCE_API_EMAIL/CONFLUENCE_API_TOKEN) ` +
    `and no complete active profile at ${cliConfigPath}.`
  )
}
