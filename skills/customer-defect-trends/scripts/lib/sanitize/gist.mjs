import { redactCredentials } from './credentials.mjs'
import { parseAffectedCustomerNames } from './pii.mjs'

const INC_OR_SN_RE = /\b(?:INC|SN)\d+\b/i
const SNOW_URL_RE = /https?:\/\/microstrategy\.service-now\.com/i

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const nameStillPresent = (gist, names) =>
  (names ?? []).some((name) => {
    if (typeof name !== 'string' || name.trim().length === 0) return false
    return new RegExp(`\\b${escapeRegExp(name.trim())}\\b`, 'i').test(gist)
  })

export function gistStillMatchesSanitizer(gist, { names } = {}) {
  if (typeof gist !== 'string' || gist.length === 0) return false
  if (INC_OR_SN_RE.test(gist) || SNOW_URL_RE.test(gist)) return true
  if (redactCredentials(gist).findings.length > 0) return true
  return nameStillPresent(gist, names)
}

export function assertGistClean(gist, names) {
  const denylist = Array.isArray(names) ? names : parseAffectedCustomerNames(names ?? '')
  if (gistStillMatchesSanitizer(gist, { names: denylist })) {
    const error = new Error('GIST_PII_REJECTED')
    error.code = 'GIST_PII_REJECTED'
    throw error
  }
  return gist
}
