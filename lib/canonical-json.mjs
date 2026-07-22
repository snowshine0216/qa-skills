// Pure: canonical lean JSON serialization shared by every store that owns
// on-disk artifacts (test_progress, objects_to_create, reviews). Canonical
// form is recursively key-sorted, minified, and terminated by exactly one
// LF — see plan-shared-context.md's Global Constraints. Agent staging JSON
// and archived legacy bytes are explicitly exempt and never route through
// this module.

import { createHash } from 'node:crypto'

// Recursively rebuilds `value` with every object's keys sorted, without
// mutating the input. Arrays keep their original element order — order is
// semantic there — while object key order is not, so it is normalized.
function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, canonicalValue(value[key])]),
  )
}

/**
 * Pure: serialize `value` as canonical lean JSON — recursively key-sorted,
 * minified (no extra whitespace), terminated by exactly one trailing LF.
 */
export function canonicalLeanJson(value) {
  return `${JSON.stringify(canonicalValue(value))}\n`
}

/**
 * Pure: hex SHA-256 digest of the UTF-8 bytes of `text`.
 */
export function sha256Bytes(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
