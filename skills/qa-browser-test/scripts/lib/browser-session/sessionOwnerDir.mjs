import { fileURLToPath } from 'node:url'
import { isAbsolute, normalize, parse, resolve } from 'node:path'

export function assertSessionOwnerDir(value, caller = 'session owner') {
  if (typeof value !== 'string' || !value || !isAbsolute(value)
      || normalize(value) !== value || parse(value).root === value) {
    throw new Error(`${caller}: sessionOwnerDir must be a normalized absolute checkout directory`)
  }
  return value
}

export function resolveSessionOwnerDir(moduleUrl = import.meta.url) {
  return resolve(fileURLToPath(new URL('../../../../../', moduleUrl)))
}

export const SESSION_OWNER_DIR = resolveSessionOwnerDir()

function ownerConflict(caller, pinned, supplied) {
  const error = new Error(
    `SESSION_OWNER_CONFLICT: ${caller} is pinned to ${pinned}; refusing conflicting owner ${supplied}`,
  )
  error.code = 'SESSION_OWNER_CONFLICT'
  error.pinnedSessionOwnerDir = pinned
  error.suppliedSessionOwnerDir = supplied
  return error
}

export function resolveSessionOwnerInput(value, caller = 'session owner') {
  return assertSessionOwnerDir(value ?? SESSION_OWNER_DIR, caller)
}

export function resolvePinnedSessionOwnerDir({ persistedSessionOwnerDir, suppliedSessionOwnerDir, caller }) {
  const pinned = assertSessionOwnerDir(
    persistedSessionOwnerDir ?? SESSION_OWNER_DIR,
    `${caller} persisted session owner`,
  )
  if (suppliedSessionOwnerDir === undefined) return pinned
  const supplied = assertSessionOwnerDir(suppliedSessionOwnerDir, `${caller} supplied session owner`)
  if (supplied !== pinned) throw ownerConflict(caller, pinned, supplied)
  return pinned
}

export function resolveRecordedSessionOwnerDir(records, suppliedSessionOwnerDir, caller) {
  if (records.length === 0) return resolveSessionOwnerInput(suppliedSessionOwnerDir, caller)
  const persistedOwners = [...new Set(records.map((record) => (
    record.session_owner_dir ?? SESSION_OWNER_DIR
  )))]
  if (persistedOwners.length > 1) {
    throw ownerConflict(caller, persistedOwners[0], persistedOwners.slice(1).join(', '))
  }
  return resolvePinnedSessionOwnerDir({
    persistedSessionOwnerDir: persistedOwners[0], suppliedSessionOwnerDir, caller,
  })
}

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`
}
