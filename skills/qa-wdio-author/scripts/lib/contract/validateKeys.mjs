import { CONTRACT_TOP_LEVEL_KEYS } from './schema.mjs'
import { isPlainObject } from './canonicalize.mjs'

const CREDENTIAL_KEYS = Object.freeze(['password', 'username', 'token'])
const ALLOWED_USERNAME = /^user_roles\[\d+\]\.username$/

export function exactKeyErrors(object, allowed, prefix) {
  const keys = Object.keys(object)
  const extra = keys.filter((key) => !allowed.includes(key))
  const missing = allowed.filter((key) => !Object.hasOwn(object, key))
  if (extra.length === 0 && missing.length === 0) return []
  return [`${prefix} must have exact keys ${allowed.join(', ')}`]
}

export function topLevelKeyErrors(contract, allowedKeys = CONTRACT_TOP_LEVEL_KEYS) {
  const keys = Object.keys(contract)
  const extra = keys.filter((key) => !allowedKeys.includes(key))
  const unknown = extra.filter((key) => !CREDENTIAL_KEYS.includes(key))
  const missing = allowedKeys.filter((key) => !keys.includes(key))
  const errors = []
  if (unknown.length > 0) errors.push(`unknown contract keys: ${unknown.join(', ')}`)
  if (missing.length > 0) errors.push(`missing contract keys: ${missing.join(', ')}`)
  return errors
}

function isForbiddenCredential(key, where) {
  return CREDENTIAL_KEYS.includes(key) && !ALLOWED_USERNAME.test(where)
}

function credentialErrorsAt(value, path) {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => credentialErrorsAt(item, `${path}[${index}]`))
  }
  if (!isPlainObject(value)) return []
  return Object.keys(value).flatMap((key) => {
    const where = path ? `${path}.${key}` : key
    const forbidden = isForbiddenCredential(key, where) ? [`${where} is forbidden`] : []
    return [...forbidden, ...credentialErrorsAt(value[key], where)]
  })
}

export function credentialErrors(contract) {
  return credentialErrorsAt(contract, '')
}
