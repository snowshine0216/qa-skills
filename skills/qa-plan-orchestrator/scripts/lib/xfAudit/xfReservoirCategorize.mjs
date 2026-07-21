// Pure categorizer for QPO Phase 4.5 reservoir-retrieval failures.
// No I/O. No env reads. No fs. Deterministic input -> output.
//
// Maps an Error (or unknown thrown value) into one of four closed categories:
//   TIMEOUT          — transport/network/abort failures
//   PARSE_ERROR      — malformed wiki article on disk, JSON.parse, frontmatter
//   MISSING          — ENOENT bubbling up from inside retrieve()
//   PROGRAMMING_ERROR — TypeError/ReferenceError/RangeError + catch-all
//
// The message is preserved verbatim from `err.message` (with String(err) and
// '<no message>' fallbacks for empty / null inputs). The stack trace is NOT
// returned — it would leak host paths into a committable artifact (AC-CAT-8).
//
// See docs/2026-05-22-xf-stage-a-cleanup/items/003-spec.md for the full ACs.

const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED'])
const PARSE_MESSAGE_REGEX = /JSON\.parse|Unexpected token|malformed|invalid YAML|invalid frontmatter/i
const TIMEOUT_MESSAGE_REGEX = /timeout/i

/**
 * Categorize a thrown value from `loadRelevantKnowledge` / `retrieve`.
 *
 * @param {Error | unknown} err
 * @returns {{ category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR', message: string }}
 */
export function categorizeReservoirFailure(err) {
  if (err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError)
    return { category: 'PROGRAMMING_ERROR', message: extractMessage(err) }
  const message = extractMessage(err)
  const category = detectCategory(err, message)
  return { category, message }
}

function extractMessage(err) {
  if (err == null) return '<no message>'
  const raw = err && err.message
  if (typeof raw === 'string' && raw.length > 0) return raw
  const stringified = String(err)
  return stringified.length > 0 ? stringified : '<no message>'
}

function detectCategory(err, message) {
  if (err == null) return 'PROGRAMMING_ERROR'
  if (isTimeout(err, message)) return 'TIMEOUT'
  if (isParseError(err, message)) return 'PARSE_ERROR'
  if (err.code === 'ENOENT') return 'MISSING'
  return 'PROGRAMMING_ERROR'
}

function isTimeout(err, message) {
  if (err && TIMEOUT_CODES.has(err.code)) return true
  if (err && err.name === 'AbortError') return true
  return TIMEOUT_MESSAGE_REGEX.test(message)
}

function isParseError(err, message) {
  if (err instanceof SyntaxError) return true
  return PARSE_MESSAGE_REGEX.test(message)
}
