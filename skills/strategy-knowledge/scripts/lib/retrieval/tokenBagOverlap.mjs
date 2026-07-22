// skills/strategy-knowledge/scripts/lib/retrieval/tokenBagOverlap.mjs
// Pure module: deterministic token-bag tokenization + set-intersection cardinality.
// No imports — zero dependencies, importable in any environment.
// Contract: per ADR-0002, retrieval uses lowercased, alphanumeric-split, distinct-set
// overlap. The two functions here are the single source of truth.

/**
 * Tokenize an input into a Set<string> of lowercased, alphanumeric-only tokens.
 *
 * Accepts string, string[], Set<string>, undefined, null.
 *  - Arrays join on ' ' before splitting.
 *  - Sets are converted via Array.from then join on ' '.
 *  - undefined / null / empty input → empty Set (no throw).
 *
 * The split regex /[^a-z0-9]+/ is ASCII-only by design — multi-byte characters
 * round-trip to empty tokens and are filtered out.
 *
 * Pure: never mutates the input.
 *
 * @param {string | string[] | Set<string> | null | undefined} input
 * @returns {Set<string>}
 */
export function tokenize(input) {
  if (input == null) return new Set()
  let text
  if (typeof input === 'string') {
    text = input
  } else if (Array.isArray(input)) {
    text = input.join(' ')
  } else if (input instanceof Set) {
    text = Array.from(input).join(' ')
  } else {
    return new Set()
  }
  const out = new Set()
  for (const tok of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (tok) out.add(tok)
  }
  return out
}

/**
 * Count distinct shared tokens between two Set<string> operands (set-intersection
 * cardinality, NOT multiset).
 *
 * Commutative; returns 0 for empty / nullish input on either side. Pure: never
 * mutates either input.
 *
 * @param {Set<string> | null | undefined} leftTokens
 * @param {Set<string> | null | undefined} rightTokens
 * @returns {number}
 */
export function countOverlap(leftTokens, rightTokens) {
  if (!leftTokens || !rightTokens) return 0
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0
  const [smaller, larger] = leftTokens.size <= rightTokens.size
    ? [leftTokens, rightTokens]
    : [rightTokens, leftTokens]
  let n = 0
  for (const tok of smaller) {
    if (larger.has(tok)) n++
  }
  return n
}
