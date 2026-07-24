// Pure: shared fixture-capability grammar consumed by qa-plan-orchestrator
// ("Requires fixture capabilities: …" on a scenario) and qa-browser-test
// ("Fixture: …" / "Provides fixture capabilities: …" on a fixture record), so
// both sides parse the same annotation syntax rather than diverging copies.
// Style mirrors skills/qa-browser-test/scripts/lib/test-plan/planGrammar.mjs:
// line-anchor regexes, pure parse fns that never throw, a separate
// diagnostics pass that re-derives issues from raw token text.
//
// Grammar (one annotation per line; semicolon-separated tokens):
//   Fixture: FX_Name
//   Provides fixture capabilities: column-axis; axis-cardinality=2
//   Requires fixture capabilities: column-axis; axis-cardinality>=2
//
// Tokens are open-vocabulary kebab-case flags EXCEPT `axis-cardinality`, the
// one numeric-only token: `=N` (exact) in Provides, `>=N` (floor) in
// Requires. The other line's operator, or `=`/`>=` on any other token, is
// grammar misuse — dropped from the lenient parse and reported by
// collectCapabilityDiagnostics instead of thrown. Requires-line flag tokens
// carry no value: presence is the whole contract ({ token, op: '=' }).

const FIXTURE_RE = /^Fixture:\s*/
const PROVIDES_RE = /^Provides fixture capabilities:\s*/
const REQUIRES_RE = /^Requires fixture capabilities:\s*/
const NUMERIC_TOKEN = 'axis-cardinality'

// Pure: strip decoration around the annotation — whitespace, a markdown
// table cell's leading/trailing "|", a list-item marker ("-"/"* "). Loops to
// convergence so either order ("| - Fixture: X |" or "- | Fixture: X |")
// resolves the same way.
function normalizeLine(rawLine) {
  let text = String(rawLine ?? '').trim()
  let previous
  do {
    previous = text
    text = text.replace(/^\|+\s*/, '')
    text = text.replace(/^[-*]\s+/, '')
    text = text.replace(/\s*\|+$/, '')
    text = text.trim()
  } while (text !== previous)
  return text
}

// Pure: semicolon-separated tokens, trimmed, blank entries dropped silently
// (no "empty_member" diagnostic — a stray ";;" just yields fewer tokens).
function splitTokens(body) {
  return body.split(';').map((t) => t.trim()).filter(Boolean)
}

export function parseFixtureLine(line) {
  const text = normalizeLine(line)
  if (!FIXTURE_RE.test(text)) return null
  const name = text.replace(FIXTURE_RE, '').trim()
  return name ? { name } : null
}

// Pure: one Provides token → { token, value? } or null if malformed
// (any non-axis-cardinality token with "=", or ">=" at all — that is the
// Requires floor operator).
function parseProvidesToken(rawToken) {
  if (rawToken.includes('>=')) return null
  const eq = rawToken.indexOf('=')
  if (eq === -1) return rawToken === NUMERIC_TOKEN ? null : { token: rawToken }
  const key = rawToken.slice(0, eq).trim()
  const valueText = rawToken.slice(eq + 1).trim()
  if (key !== NUMERIC_TOKEN || !/^\d+$/.test(valueText)) return null
  return { token: key, value: Number(valueText) }
}

export function parseProvidesLine(line) {
  const text = normalizeLine(line)
  if (!PROVIDES_RE.test(text)) return null
  const capabilities = splitTokens(text.replace(PROVIDES_RE, '')).map(parseProvidesToken).filter(Boolean)
  return { capabilities }
}

// Pure: one Requires token → { token, op, value? } or null if malformed.
// Bare flags become { token, op: '=' } (presence is the whole requirement).
function parseRequiresToken(rawToken) {
  const ge = rawToken.indexOf('>=')
  if (ge !== -1) {
    const key = rawToken.slice(0, ge).trim()
    const valueText = rawToken.slice(ge + 2).trim()
    if (key !== NUMERIC_TOKEN || !/^\d+$/.test(valueText)) return null
    return { token: key, op: '>=', value: Number(valueText) }
  }
  if (rawToken.includes('=')) return null
  return rawToken === NUMERIC_TOKEN ? null : { token: rawToken, op: '=' }
}

export function parseRequiresLine(line) {
  const text = normalizeLine(line)
  if (!REQUIRES_RE.test(text)) return null
  const requirements = splitTokens(text.replace(REQUIRES_RE, '')).map(parseRequiresToken).filter(Boolean)
  return { requirements }
}

export function isCapabilityAnnotationLine(line) {
  const text = normalizeLine(line)
  return FIXTURE_RE.test(text) || PROVIDES_RE.test(text) || REQUIRES_RE.test(text)
}

// Pure: number | null. null means UNKNOWN, never zero — either no explicit
// `axis-cardinality=N` token at all, OR two tokens that disagree.
//
// Disagreement resolves to UNKNOWN rather than first-wins because this value
// decides a deterministic, phase-halting gate. An author who omits one
// fixture's `Fixture:` line makes the following `Provides` attach to the
// PREVIOUS fixture, so one entry legitimately ends up holding two
// cardinalities; picking either is a guess, and a guess must never become a
// deterministic failure. Unknown routes to the reviewer, which is the safe
// direction. (collectCapabilityDiagnostics separately reports
// conflicting_cardinality when both values sit on one line.)
export function explicitAxisCardinality(provides) {
  const capabilities = (provides && provides.capabilities) || []
  const values = capabilities
    .filter((cap) => cap.token === NUMERIC_TOKEN && typeof cap.value === 'number')
    .map((cap) => cap.value)
  return new Set(values).size === 1 ? values[0] : null
}

// Pure: one requirement against `provides` → [] (met) or one entry, reason
// 'absent' | 'unknown' (numeric, no explicit cardinality) | 'below'.
function unmetFor(requirement, provides, capabilities) {
  if (requirement.token === NUMERIC_TOKEN && requirement.op === '>=' && typeof requirement.value === 'number') {
    const cardinality = explicitAxisCardinality(provides)
    if (cardinality === null) return [{ token: requirement.token, reason: 'unknown' }]
    return cardinality >= requirement.value ? [] : [{ token: requirement.token, reason: 'below' }]
  }
  const present = capabilities.some((cap) => cap.token === requirement.token)
  return present ? [] : [{ token: requirement.token, reason: 'absent' }]
}

export function satisfiesRequirements(provides, requires) {
  const capabilities = (provides && provides.capabilities) || []
  const requirements = (requires && requires.requirements) || []
  const unmet = requirements.flatMap((requirement) => unmetFor(requirement, provides, capabilities))
  return { ok: unmet.length === 0, unmet }
}

// Pure: token key ("axis-cardinality" out of "axis-cardinality>=2"), tracked
// independently of parseProvidesToken/parseRequiresToken so a malformed
// token (e.g. "axis-cardinality=x") is still checked for duplicates.
function tokenKey(rawToken) {
  const cut = rawToken.indexOf('>=') !== -1 ? rawToken.indexOf('>=') : rawToken.indexOf('=')
  return (cut === -1 ? rawToken : rawToken.slice(0, cut)).trim()
}

function tokenValueText(rawToken) {
  const ge = rawToken.indexOf('>=')
  if (ge !== -1) return rawToken.slice(ge + 2).trim()
  const eq = rawToken.indexOf('=')
  return eq === -1 ? null : rawToken.slice(eq + 1).trim()
}

// Pure: 'duplicate_capability' | 'conflicting_cardinality', at most one of
// each. 2+ DISTINCT axis-cardinality values on a line → conflicting_cardinality
// only (the more specific defect, suppressing duplicate_capability for that
// key); any other repeated value → duplicate_capability.
function duplicateCodes(rawTokens) {
  const valuesByKey = new Map()
  rawTokens.forEach((rawToken) => {
    const key = tokenKey(rawToken)
    const value = tokenValueText(rawToken) ?? ''
    valuesByKey.set(key, [...(valuesByKey.get(key) ?? []), value])
  })
  const codes = new Set()
  valuesByKey.forEach((values, key) => {
    const distinct = new Set(values)
    if (key === NUMERIC_TOKEN && distinct.size > 1) codes.add('conflicting_cardinality')
    else if (values.length > distinct.size) codes.add('duplicate_capability')
  })
  return [...codes]
}

// Pure: 'malformed_capability' at most once per line, however many tokens fail.
function malformedCodes(rawTokens, tokenParser) {
  return rawTokens.some((rawToken) => tokenParser(rawToken) === null) ? ['malformed_capability'] : []
}

function statementDiagnostics(lineNumber, body, tokenParser) {
  const rawTokens = splitTokens(body)
  const codes = [...malformedCodes(rawTokens, tokenParser), ...duplicateCodes(rawTokens)]
  return codes.map((code) => ({ line: lineNumber, code }))
}

function lineDiagnostics(lineNumber, rawLine) {
  const text = normalizeLine(rawLine)
  if (FIXTURE_RE.test(text)) {
    return parseFixtureLine(rawLine) ? [] : [{ line: lineNumber, code: 'malformed_fixture' }]
  }
  if (PROVIDES_RE.test(text)) {
    return statementDiagnostics(lineNumber, text.replace(PROVIDES_RE, ''), parseProvidesToken)
  }
  if (REQUIRES_RE.test(text)) {
    return statementDiagnostics(lineNumber, text.replace(REQUIRES_RE, ''), parseRequiresToken)
  }
  return []
}

// Pure: diagnostics across a fixture doc's Fixture/Provides/Requires lines,
// each code at most once per (line, code) — malformed_capability,
// duplicate_capability, conflicting_cardinality (see duplicateCodes), and
// malformed_fixture (a Fixture: line with no valid name). Accepts a full
// multi-line string or an array of already-split lines; `line` is
// 1-indexed, mirroring planGrammar's convention.
export function collectCapabilityDiagnostics(lines) {
  const list = Array.isArray(lines) ? lines : String(lines ?? '').split('\n')
  return list.flatMap((rawLine, idx) => lineDiagnostics(idx + 1, rawLine))
}
