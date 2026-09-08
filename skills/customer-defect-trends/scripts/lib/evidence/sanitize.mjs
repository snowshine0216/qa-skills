import { redactCredentials } from '../sanitize/credentials.mjs'
import { stripPii } from '../sanitize/pii.mjs'

export function sanitizeEvidenceText(text, names = []) {
  return stripPii(redactCredentials(text).text, names)
}

function sanitizeValue(value, names) {
  if (typeof value === 'string') return sanitizeEvidenceText(value, names)
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, names))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeValue(item, names)]),
    )
  }
  return value
}

export function sanitizeLookup(lookup, names = []) {
  return sanitizeValue(lookup, names)
}
