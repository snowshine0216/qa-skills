// RFC 8785 (JCS)-style canonical JSON serializer + SHA-256 helper
// (spec §4/§7, plan Task 3). Pure, plus a thin node:crypto edge for hashing.

import { createHash } from 'node:crypto'

// JSON string escaping per the JSON spec (RFC 8259 §7): backslash, quote,
// control characters. `JSON.stringify` on a bare string already does this
// correctly and deterministically, so it is reused rather than reimplemented.
function serializeString(value) {
  return JSON.stringify(value)
}

function serializeNumber(value) {
  if (!Number.isFinite(value)) {
    throw new Error('canonicalize: non-finite numbers are not representable in canonical JSON')
  }
  return JSON.stringify(value)
}

function serializeArray(value) {
  return '[' + value.map(serialize).join(',') + ']'
}

// Object keys are sorted by UTF-16 code unit order — the default comparator
// used by Array.prototype.sort() on strings already compares by UTF-16 code
// unit, which is exactly the RFC 8785 requirement.
function serializeObject(value) {
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort()
  const entries = keys.map((key) => serializeString(key) + ':' + serialize(value[key]))
  return '{' + entries.join(',') + '}'
}

function serialize(value) {
  if (value === null) return 'null'
  if (value === true) return 'true'
  if (value === false) return 'false'
  const type = typeof value
  if (type === 'number') return serializeNumber(value)
  if (type === 'string') return serializeString(value)
  if (Array.isArray(value)) return serializeArray(value)
  if (type === 'object') return serializeObject(value)
  throw new Error('canonicalize: unsupported value type "' + type + '"')
}

export function canonicalize(value) {
  return serialize(value)
}

export function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex')
}
