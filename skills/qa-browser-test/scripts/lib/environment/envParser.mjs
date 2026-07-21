// Pure: parse multi-env / multi-user CLI flags into the canonical `envs` structure.
//
// Per design rev 3 (2026-04-17):
// - Each role (`library`, `webstation`, `bi_web`) holds two independent named collections:
//   `urls` (name → URL) and `users` (name → { user, pass_env })
// - Slot names must match `[a-z][a-z0-9_]*`. `default` is reserved; only synthesizable via
//   shorthand flags (e.g. `--library-url https://...`).
// - `--shared-user <slot>=<user>:<pass>` fans out to every role without that slot.
// - Flag values always override env-var values.
// - Passwords are never embedded in the on-disk `envs`; instead, each user slot carries a
//   `pass_env` field naming the env var that holds the password at runtime.
// - Library is required (at least one URL slot + one user slot).

import { MAX_LANES } from '../browser-session/sessionName.mjs'

const ROLES = ['library', 'webstation', 'bi_web']
const ROLE_ENV_PREFIX = { library: 'QA_LIBRARY', webstation: 'QA_WEBSTATION', bi_web: 'QA_BI' }
const SLOT_NAME_RE = /^[a-z][a-z0-9_]*$/
const DEFAULT_SLOT_NAME = 'default'

// Parallel is ON by default: an unset/unparseable lane count fans out to the full lane cap.
const PARALLEL_DEFAULT_LANES = MAX_LANES
const PARALLEL_OFF_RE = /^(false|0|no|off)$/i

// Pure: resolve the Stage 6 lane count from the environment.
//   - QA_BROWSER_PARALLEL in {false,0,no,off} → 1 (hard serial override, wins over LANES)
//   - QA_BROWSER_LANES=<int>                  → clamp to [1, MAX_LANES]
//   - unset / blank / non-numeric             → PARALLEL_DEFAULT_LANES (5)
export function resolveLaneCount(env = {}) {
  const e = env ?? {}
  const parallel = e.QA_BROWSER_PARALLEL
  if (typeof parallel === 'string' && PARALLEL_OFF_RE.test(parallel.trim())) return 1

  const raw = e.QA_BROWSER_LANES
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const n = Number.parseInt(String(raw).trim(), 10)
    if (Number.isFinite(n)) return Math.max(1, Math.min(MAX_LANES, n))
    // non-numeric → fall through to the default
  }
  return PARALLEL_DEFAULT_LANES
}

class EnvParseError extends Error {
  constructor(message) {
    super(message)
    this.name = 'EnvParseError'
  }
}

// Pure: parse one `name=value` or `value` token.
// Returns { name, value, shorthand, raw } — `shorthand` is true when no `=` was present.
export function parseSlotToken(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new EnvParseError('Empty slot value')
  }
  const eqIdx = raw.indexOf('=')
  if (eqIdx === -1) {
    return { name: DEFAULT_SLOT_NAME, value: raw, shorthand: true, raw }
  }
  const name = raw.slice(0, eqIdx)
  const value = raw.slice(eqIdx + 1)
  return { name, value, shorthand: false, raw }
}

// Pure: split `user:pass` — the last `:` separates pass. user may not contain `:`.
function splitUserPass(raw, context) {
  const colonIdx = raw.indexOf(':')
  if (colonIdx === -1) {
    throw new EnvParseError(`${context}: expected \`user:pass\`, got \`${raw}\``)
  }
  const user = raw.slice(0, colonIdx)
  const pass = raw.slice(colonIdx + 1)
  if (user.length === 0 || pass.length === 0) {
    throw new EnvParseError(`${context}: user and pass must both be non-empty in \`${raw}\``)
  }
  return { user, pass }
}

// Pure: validate a slot name matches the regex; throws EnvParseError on failure.
export function validateSlotName(name, context) {
  if (!SLOT_NAME_RE.test(name)) {
    throw new EnvParseError(
      `${context}: invalid slot name \`${name}\` (must match ${SLOT_NAME_RE.source} — lowercase letter start, then letters/digits/underscore)`,
    )
  }
}

// Pure: build the password env var name for a (role, slot) pair.
export function passwordEnvName(role, slotName) {
  const prefix = ROLE_ENV_PREFIX[role]
  if (!prefix) throw new EnvParseError(`Unknown role: ${role}`)
  return `${prefix}_${slotName.toUpperCase()}_PASS`
}

// Pure: build the user env var name for a (role, slot) pair.
function userEnvName(role, slotName) {
  const prefix = ROLE_ENV_PREFIX[role]
  return `${prefix}_${slotName.toUpperCase()}_USER`
}

// Pure: build the URL env var name for a (role, slot) pair.
function urlEnvName(role, slotName) {
  const prefix = ROLE_ENV_PREFIX[role]
  return `${prefix}_${slotName.toUpperCase()}_URL`
}

// Pure: collect URL slots from CLI flag array for one role.
// Rejects `default=...` explicit, rejects mixed shorthand + named within the role.
function collectUrlSlots(rawFlags, role) {
  const tokens = (rawFlags || []).map(raw => parseSlotToken(raw))
  if (tokens.length === 0) return {}

  const hasShorthand = tokens.some(t => t.shorthand)
  const hasNamed = tokens.some(t => !t.shorthand)
  if (hasShorthand && hasNamed) {
    throw new EnvParseError(
      `${role}: cannot mix shorthand (\`--${normalizeRoleFlag(role)}-url <url>\`) with named form (\`--${normalizeRoleFlag(role)}-url name=<url>\`) in the same role. Pick one style per role.`,
    )
  }

  const urls = {}
  for (const t of tokens) {
    if (t.shorthand) {
      // Shorthand synthesizes `default` — but forbid repeating it within one role
      if (urls[DEFAULT_SLOT_NAME] !== undefined) {
        throw new EnvParseError(
          `${role}: shorthand URL was given twice. Use named slots (\`name=<url>\`) to define more than one URL per role.`,
        )
      }
      urls[DEFAULT_SLOT_NAME] = t.value
      continue
    }
    if (t.name === DEFAULT_SLOT_NAME) {
      throw new EnvParseError(
        `${role}: slot name \`default\` is reserved. Omit the \`default=\` prefix (use \`--${normalizeRoleFlag(role)}-url <url>\` for the single-slot case).`,
      )
    }
    validateSlotName(t.name, `${role}.urls`)
    if (urls[t.name] !== undefined) {
      throw new EnvParseError(`${role}.urls: slot \`${t.name}\` was defined twice`)
    }
    urls[t.name] = t.value
  }
  return urls
}

// Pure: collect user slots from CLI flag array for one role.
function collectUserSlots(rawFlags, role) {
  const tokens = (rawFlags || []).map(raw => parseSlotToken(raw))
  if (tokens.length === 0) return { users: {}, passwords: {} }

  const hasShorthand = tokens.some(t => t.shorthand)
  const hasNamed = tokens.some(t => !t.shorthand)
  if (hasShorthand && hasNamed) {
    throw new EnvParseError(
      `${role}: cannot mix shorthand (\`--${normalizeRoleFlag(role)}-user <user:pass>\`) with named form (\`--${normalizeRoleFlag(role)}-user name=<user:pass>\`) in the same role.`,
    )
  }

  const users = {}
  const passwords = {}
  for (const t of tokens) {
    if (t.shorthand) {
      if (users[DEFAULT_SLOT_NAME] !== undefined) {
        throw new EnvParseError(
          `${role}: shorthand user was given twice. Use named slots (\`name=<user:pass>\`) to define more than one user per role.`,
        )
      }
      const { user, pass } = splitUserPass(t.value, `${role}.users.default`)
      const passEnv = passwordEnvName(role, DEFAULT_SLOT_NAME)
      users[DEFAULT_SLOT_NAME] = { user, pass_env: passEnv }
      passwords[passEnv] = pass
      continue
    }
    if (t.name === DEFAULT_SLOT_NAME) {
      throw new EnvParseError(
        `${role}: slot name \`default\` is reserved. Omit the \`default=\` prefix for the single-slot case.`,
      )
    }
    validateSlotName(t.name, `${role}.users`)
    if (users[t.name] !== undefined) {
      throw new EnvParseError(`${role}.users: slot \`${t.name}\` was defined twice`)
    }
    const { user, pass } = splitUserPass(t.value, `${role}.users.${t.name}`)
    const passEnv = passwordEnvName(role, t.name)
    users[t.name] = { user, pass_env: passEnv }
    passwords[passEnv] = pass
  }
  return { users, passwords }
}

// Pure: apply --shared-user fan-out. Shared users land in any role that:
//   - has at least one URL configured (so the role is in play), AND
//   - does not already have a user slot with the same name
function applySharedUsers(envs, sharedUserFlags) {
  const sharedPasswords = {}
  const updatedEnvs = { ...envs }

  for (const raw of sharedUserFlags || []) {
    const token = parseSlotToken(raw)
    if (token.shorthand) {
      throw new EnvParseError(
        `--shared-user requires \`<slot>=<user:pass>\` form. Got \`${raw}\` (no slot name).`,
      )
    }
    if (token.name === DEFAULT_SLOT_NAME) {
      throw new EnvParseError(
        `--shared-user: slot name \`default\` is reserved.`,
      )
    }
    validateSlotName(token.name, '--shared-user')
    const { user, pass } = splitUserPass(token.value, `--shared-user.${token.name}`)

    for (const role of ROLES) {
      const roleEnv = updatedEnvs[role]
      // Role must be configured (have at least one URL slot) to receive the shared user.
      if (!roleEnv || Object.keys(roleEnv.urls || {}).length === 0) continue
      if (roleEnv.users && roleEnv.users[token.name]) continue // role-scoped wins
      const passEnv = passwordEnvName(role, token.name)
      const updatedRole = {
        ...roleEnv,
        users: {
          ...(roleEnv.users || {}),
          [token.name]: { user, pass_env: passEnv },
        },
      }
      updatedEnvs[role] = updatedRole
      sharedPasswords[passEnv] = pass
    }
  }

  return { envs: updatedEnvs, passwords: sharedPasswords }
}

// Pure: merge env-var-provided slots onto existing envs.
// For each QA_<ROLE>_<SLOT>_{URL,USER,PASS} env var, populate the role/slot entry
// unless the flag already defined it (flag wins).
function mergeEnvVars(envs, envVars) {
  const next = { ...envs }
  const passwords = {}

  for (const [key, value] of Object.entries(envVars || {})) {
    const parsed = parseQaEnvKey(key)
    if (!parsed) continue
    const { role, slot, kind } = parsed
    // Slot must match the regex — silently skip malformed ones in env vars.
    if (!SLOT_NAME_RE.test(slot)) continue

    next[role] = next[role] || { urls: {}, users: {} }
    const current = next[role]

    if (kind === 'URL') {
      if (current.urls && current.urls[slot] !== undefined) continue
      next[role] = { ...current, urls: { ...(current.urls || {}), [slot]: value } }
    } else if (kind === 'USER') {
      const users = current.users || {}
      if (users[slot]) continue
      // Need to know the PASS too — we'll populate in a second pass, but set the user now.
      const passEnv = passwordEnvName(role, slot)
      next[role] = {
        ...current,
        users: { ...users, [slot]: { user: value, pass_env: passEnv } },
      }
    } else if (kind === 'PASS') {
      // Pass-through: only recorded in passwords map. pass_env reference was set above
      // (or will be after a full pass completes). We'll deduplicate in the caller.
      const passEnv = passwordEnvName(role, slot)
      passwords[passEnv] = value
    }
  }

  // Note: if a USER was set via env var but no matching PASS was present in the
  // input envVars map, validateFinalEnvs (called by buildEnvs) throws at build
  // time. Callers must pass the full password set explicitly — envParserCli
  // does this via `envVars: process.env`.

  return { envs: next, passwords }
}

// Pure: parse a QA_* env var key.
// Matches QA_LIBRARY_<SLOT>_URL, QA_WEBSTATION_<SLOT>_USER, QA_BI_<SLOT>_PASS, etc.
export function parseQaEnvKey(key) {
  const m = key.match(/^QA_(LIBRARY|WEBSTATION|BI)_([A-Z0-9_]+)_(URL|USER|PASS)$/)
  if (!m) return null
  const rolePrefix = m[1]
  const role = rolePrefix === 'BI' ? 'bi_web' : rolePrefix.toLowerCase()
  const slot = m[2].toLowerCase()
  const kind = m[3]
  return { role, slot, kind }
}

// Pure: normalise role to CLI flag form. `bi_web` → `bi`.
function normalizeRoleFlag(role) {
  return role === 'bi_web' ? 'bi' : role
}

// Pure: validate the final envs shape — library must have at least one URL + one user.
// Also validates that every populated user slot has a corresponding password entry in
// the passwords bag; a missing password is an early error rather than a runtime failure.
function validateFinalEnvs(envs, passwords = {}) {
  const errors = []
  const library = envs.library || {}
  const urlCount = Object.keys(library.urls || {}).length
  const userCount = Object.keys(library.users || {}).length
  if (urlCount === 0) {
    errors.push('Missing library URL. Provide at least `--library-url <url>` or `QA_LIBRARY_<SLOT>_URL`.')
  }
  if (userCount === 0) {
    errors.push('Missing library user. Provide at least `--library-user <user:pass>` or `QA_LIBRARY_<SLOT>_USER`+`QA_LIBRARY_<SLOT>_PASS`.')
  }
  for (const role of ROLES) {
    for (const [slot, userSlot] of Object.entries(envs[role]?.users || {})) {
      if (userSlot.pass_env && !(userSlot.pass_env in passwords)) {
        errors.push(`Missing password for \`${role}.${slot}\`: set \`${userSlot.pass_env}\`.`)
      }
    }
  }
  if (errors.length > 0) {
    throw new EnvParseError(errors.join(' '))
  }
}

/**
 * Pure: build the canonical `envs` structure from structured CLI inputs and env vars.
 *
 * @param {object} input
 * @param {string[]} [input.libraryUrls]    Raw `--library-url` arg values.
 * @param {string[]} [input.libraryUsers]   Raw `--library-user` arg values.
 * @param {string[]} [input.webstationUrls] Raw `--webstation-url` arg values.
 * @param {string[]} [input.webstationUsers] Raw `--webstation-user` arg values.
 * @param {string[]} [input.biUrls]         Raw `--bi-url` arg values.
 * @param {string[]} [input.biUsers]        Raw `--bi-user` arg values.
 * @param {string[]} [input.sharedUsers]    Raw `--shared-user` arg values.
 * @param {Record<string,string>} [input.envVars] Process env vars (only QA_* matter).
 * @returns {{ envs: object, passwords: Record<string,string> }}
 * @throws {EnvParseError} on validation failure.
 */
export function buildEnvs(input = {}) {
  const libraryUrls = collectUrlSlots(input.libraryUrls, 'library')
  const libraryUsersRes = collectUserSlots(input.libraryUsers, 'library')
  const webstationUrls = collectUrlSlots(input.webstationUrls, 'webstation')
  const webstationUsersRes = collectUserSlots(input.webstationUsers, 'webstation')
  const biUrls = collectUrlSlots(input.biUrls, 'bi_web')
  const biUsersRes = collectUserSlots(input.biUsers, 'bi_web')

  // Build base envs from flag-provided slots.
  const flagEnvs = {}
  if (Object.keys(libraryUrls).length > 0 || Object.keys(libraryUsersRes.users).length > 0) {
    flagEnvs.library = { urls: libraryUrls, users: libraryUsersRes.users }
  }
  if (Object.keys(webstationUrls).length > 0 || Object.keys(webstationUsersRes.users).length > 0) {
    flagEnvs.webstation = { urls: webstationUrls, users: webstationUsersRes.users }
  }
  if (Object.keys(biUrls).length > 0 || Object.keys(biUsersRes.users).length > 0) {
    flagEnvs.bi_web = { urls: biUrls, users: biUsersRes.users }
  }

  const flagPasswords = {
    ...libraryUsersRes.passwords,
    ...webstationUsersRes.passwords,
    ...biUsersRes.passwords,
  }

  // Merge env-var slots (flags already win because collectUrlSlots / collectUserSlots
  // populated flagEnvs first; mergeEnvVars only fills gaps).
  const merged = mergeEnvVars(flagEnvs, input.envVars || {})
  const envsAfterEnvVars = merged.envs
  const envVarPasswords = merged.passwords

  // Apply shared-user fan-out on top of merged envs.
  const sharedResult = applySharedUsers(envsAfterEnvVars, input.sharedUsers || [])
  const finalEnvs = sharedResult.envs
  const sharedPasswords = sharedResult.passwords

  // Passwords: flag-provided beat env-var-provided beat shared-user.
  const allPasswords = { ...sharedPasswords, ...envVarPasswords, ...flagPasswords }

  // Deduplicate role keys so the returned envs always has `urls` + `users` objects.
  for (const role of ROLES) {
    if (!finalEnvs[role]) continue
    finalEnvs[role] = {
      urls: finalEnvs[role].urls || {},
      users: finalEnvs[role].users || {},
    }
  }

  validateFinalEnvs(finalEnvs, allPasswords)

  return { envs: finalEnvs, passwords: allPasswords }
}

// Pure: resolve a `{role.slot.url}` / `{role.slot.user}` reference against envs.
// Returns the resolved string or throws with a context-rich error.
export function resolveSlotRef(envs, role, slotName, kind) {
  if (!envs || !envs[role]) {
    throw new EnvParseError(`Role \`${role}\` not configured in envs`)
  }
  if (kind === 'url') {
    const url = envs[role].urls?.[slotName]
    if (!url) throw new EnvParseError(`Slot \`${role}.${slotName}.url\` not configured`)
    return url
  }
  if (kind === 'user') {
    const slot = envs[role].users?.[slotName]
    if (!slot) throw new EnvParseError(`Slot \`${role}.${slotName}.user\` not configured`)
    return slot.user
  }
  throw new EnvParseError(`Unknown ref kind: ${kind}`)
}

// Pure: interpolate `{role.slot.url}` / `{role.slot.user}` references inline.
// Any unknown ref raises EnvParseError with the offending token in the message.
export function interpolateSlotRefs(text, envs) {
  if (!text) return text
  return text.replace(/\{([a-z_]+)\.([a-z0-9_]+)\.(url|user)\}/g, (match, role, slot, kind) => {
    return resolveSlotRef(envs, role, slot, kind)
  })
}

// Pure: strip passwords from envs for safe serialization. Deep-clones to avoid mutation.
// Returns a JSON-safe object without pass fields (only pass_env references remain).
export function stripPasswords(envs) {
  const out = {}
  for (const role of ROLES) {
    if (!envs[role]) continue
    const users = {}
    for (const [name, slot] of Object.entries(envs[role].users || {})) {
      users[name] = { user: slot.user, pass_env: slot.pass_env }
    }
    out[role] = { urls: { ...(envs[role].urls || {}) }, users }
  }
  return out
}

export { EnvParseError, ROLES, passwordEnvName as _passwordEnvName, userEnvName as _userEnvName, urlEnvName as _urlEnvName }
