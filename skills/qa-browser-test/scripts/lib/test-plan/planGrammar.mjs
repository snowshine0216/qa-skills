// Pure: the qa_plan_final.md declaration grammar — "Applies to:" surface×mode
// matrix lines and "Iterates:" dimension lines — extracted from parseQaPlan.mjs
// so v2 consumers can reuse the exact same grammar without re-implementing it.
//
// QPO-vocabulary-agnostic: this module knows nothing about spines, registries,
// or coverage ledgers — only the declaration-line syntax itself.
//
// parseIteratesLine / parseMatrixLine are moved verbatim from parseQaPlan.mjs
// (formerly module-private, lines 72-98) — behavior is byte-identical; see the
// parseQaPlan regression suite for proof.

// Exported: the declaration-line anchors are the single source of truth —
// parseQaPlan.mjs imports these rather than redefining its own copies, so the
// two modules can never drift apart. None carries the "g" flag, so a shared
// instance is safe to reuse across repeated .test()/.replace() calls (no
// mutable lastIndex state to worry about).
export const APPLIES_TO_RE = /^Applies to:\s*/
export const ITERATES_RE = /^Iterates:\s*/
export const RISK_REFS_RE = /^Risk refs:\s*/i
export const FIXTURE_ISOLATION_RE = /^Fixture isolation:\s*(exclusive|shared)\s*$/i

// Pure: 'exclusive'|'shared' from a Fixture isolation leaf, else null (lenient:
// any other value is not a declaration and falls through as a step).
export function parseFixtureIsolationLine(leaf) {
  const match = String(leaf ?? '').match(FIXTURE_ISOLATION_RE)
  return match ? match[1].toLowerCase() : null
}
const BULLET_LINE_RE = /^\s*[-*]\s+(.*)$/

// Task 2 (upstream fixture capability grammar, B1/B2): `Fixture:` /
// `Provides fixture capabilities:` / `Requires fixture capabilities:` are a
// THIRD declaration-line family, alongside Applies-to/Iterates above — same
// "metadata, never a step" contract. The actual token grammar lives in
// `lib/fixture-capabilities.mjs` (shared with qa-plan-orchestrator); this
// module only re-exports it so parseQaPlan.mjs recognizes and routes the
// three forms without reimplementing their parsing — a single grammar, never
// two copies that could drift.
export {
  isCapabilityAnnotationLine,
  parseFixtureLine,
  parseProvidesLine,
  parseRequiresLine,
} from '../../../../../lib/fixture-capabilities.mjs'

// Pure: parse "Library-Report/authoring; X/consumption" into [{surface, mode}].
// The surface is an opaque blob — split only on the single "/", never the "-".
export function parseMatrixLine(text) {
  return text.replace(APPLIES_TO_RE, '')
    .split(';')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const slash = pair.indexOf('/')
      if (slash === -1) return { surface: pair, mode: '' }
      return { surface: pair.slice(0, slash).trim(), mode: pair.slice(slash + 1).trim() }
    })
}

// Pure: parse "column-axis-sortable-object-type = Metric (new capability); Attribute"
// into { dimension, values[] }. Split on the FIRST "=" (dimension ids never contain
// "="); values split on ";". Inner chars (parens, spaces, "/") preserved verbatim.
// Malformed (no "=", empty dimension, or zero non-empty values) → null; the caller
// then degrades the leaf to a plain step (parser lenient, ADR 0012).
export function parseIteratesLine(text) {
  const body = text.replace(ITERATES_RE, '')
  const eq = body.indexOf('=')
  if (eq === -1) return null
  const dimension = body.slice(0, eq).trim()
  if (!dimension) return null
  const values = body.slice(eq + 1).split(';').map((v) => v.trim()).filter(Boolean)
  if (values.length === 0) return null
  return { dimension, values }
}

// Pure: bullet content of a line ("- " or "* ", any indent), or null if the line
// is not a bullet. A minimal local scanner — deliberately not the full
// indentLevel/category/scenario tree parseQaPlan.mjs builds, since every
// diagnostic below is self-contained on its own declaration line.
function bulletContent(line) {
  const match = line.match(BULLET_LINE_RE)
  return match ? match[1].trim() : null
}

// Pure: true if a raw ";"-split (pre-trim-and-filter) list has a blank entry —
// a stray or trailing ";" the lenient grammar above silently drops rather than
// rejects.
function hasEmptyMember(rawParts) {
  return rawParts.some((part) => part.trim() === '')
}

// Pure: true if any two parsed matrix tuples share the same surface/mode key.
// The matrix is always a single declaration line per scenario, so a within-line
// duplicate IS a within-scenario duplicate.
function hasDuplicateTuple(tuples) {
  const keys = tuples.map((tuple) => `${tuple.surface}/${tuple.mode}`)
  return new Set(keys).size !== keys.length
}

// Pure: diagnostics for one "Iterates:" bullet line.
function iteratesDiagnostics(line, text) {
  if (!parseIteratesLine(text)) {
    return [{ line, kind: 'malformed_iterates', text }]
  }
  const body = text.replace(ITERATES_RE, '')
  const rawValues = body.slice(body.indexOf('=') + 1).split(';')
  return hasEmptyMember(rawValues) ? [{ line, kind: 'empty_member', text }] : []
}

// Pure: diagnostics for one "Applies to:" bullet line — a tuple missing its "/",
// a blank member between ";" separators, and repeated surface/mode tuples.
function matrixDiagnostics(line, text) {
  const tuples = parseMatrixLine(text)
  const rawPairs = text.replace(APPLIES_TO_RE, '').split(';')
  const kinds = [
    tuples.some((tuple) => tuple.mode === '') && 'malformed_matrix',
    hasEmptyMember(rawPairs) && 'empty_member',
    hasDuplicateTuple(tuples) && 'duplicate_matrix_tuple',
  ].filter(Boolean)
  return kinds.map((kind) => ({ line, kind, text }))
}

// Pure: scan a full qa_plan_final.md for malformed/empty/duplicate declaration
// lines. 1-indexed line numbers. QPO-vocabulary-agnostic — no spine/registry
// artifacts are read; only "Applies to:"/"Iterates:" bullet-line syntax.
export function collectDeclarationDiagnostics(markdownText) {
  const lines = (markdownText || '').split('\n')
  return lines.flatMap((rawLine, idx) => {
    const content = bulletContent(rawLine)
    if (content === null) return []
    if (ITERATES_RE.test(content)) return iteratesDiagnostics(idx + 1, content)
    if (APPLIES_TO_RE.test(content)) return matrixDiagnostics(idx + 1, content)
    return []
  })
}
