// Producer for operator-requested checks (ADR 0037, user stories 3 and 14).
// The operator request (FQPO_REQUEST_FILE, captured at phase 0) may name checks
// the plan must carry, either as explicit `OP-<n>: <text>` lines (the id must contain a digit) or as bullets
// under an "Operator checks:" line. They are written to
// context/operator_checks_<KEY>.json; the v5 outline must place each one, and
// only under X-Func (outline gate).
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// An id is OP- plus a token with a digit (OP-1, OP-12a), at the start of a line
// or a bullet; prose such as "Op-ed: ..." is not a check.
const EXPLICIT_RE = /^\s*(?:[-*]\s+)?(op-(?=[a-z0-9]*\d)[a-z0-9]+)\s*[:\u2014-]\s*(\S.*?)\s*$/i
const HEADING_RE = /^\s*(?:#+\s*)?operator checks?\s*:?\s*$/i
const BULLET_RE = /^\s*[-*]\s+(\S.*?)\s*$/

// Pure: raw entries in request order. An "Operator checks:" section is its
// bullet lines (blank lines before the first bullet are allowed) and ends at
// the first blank or non-bullet line after the bullets start.
function rawChecks(text) {
  const checks = []
  let underHeading = false
  let started = false
  for (const line of String(text ?? '').split('\n')) {
    const explicit = EXPLICIT_RE.exec(line)
    if (explicit) { checks.push({ id: explicit[1].toUpperCase(), text: explicit[2] }); continue }
    if (HEADING_RE.test(line)) { underHeading = true; started = false; continue }
    const bullet = underHeading ? BULLET_RE.exec(line) : null
    if (bullet) { checks.push({ id: null, text: bullet[1] }); started = true }
    else if (underHeading && !started && !line.trim()) continue
    else underHeading = false
  }
  return checks
}

/**
 * Pure: `{ checks, duplicates }` for the operator request text. OP- ids are
 * case-insensitive (stored upper-case); unnumbered bullets get the next free
 * OP-<n>. A repeated id keeps its first entry and is reported in duplicates.
 */
export function parseOperatorChecks(text) {
  const raw = rawChecks(text)
  const used = new Set(raw.map((c) => c.id).filter(Boolean))
  let next = 1
  const named = raw.map((c) => {
    if (c.id) return c
    while (used.has(`OP-${next}`)) next += 1
    used.add(`OP-${next}`)
    return { id: `OP-${next}`, text: c.text }
  })
  const seen = new Set()
  const checks = []
  const duplicates = []
  for (const c of named) {
    if (seen.has(c.id)) duplicates.push(c)
    else { seen.add(c.id); checks.push(c) }
  }
  return { checks, duplicates }
}

/** Pure: the OP- checks named in the operator request text. */
export const extractOperatorChecks = (text) => parseOperatorChecks(text).checks

export const operatorChecksPath = (runDir, featureId) => join(runDir, 'context', `operator_checks_${featureId}.json`)

/**
 * I/O: write the run's operator checks. Always writes (checks: [] when the
 * request names none) so a stale file from an earlier request cannot survive.
 */
export async function writeOperatorChecks({ runDir, featureId, text, io = console }) {
  const { checks, duplicates } = parseOperatorChecks(text)
  if (duplicates.length) io.log(`WARN [operator-checks] duplicate id(s) kept first, ignored later: ${duplicates.map((d) => `${d.id} ("${d.text}")`).join(', ')}`)
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(operatorChecksPath(runDir, featureId), `${JSON.stringify({ schema_version: 1, feature_key: featureId, checks, duplicates }, null, 2)}\n`, 'utf8')
  return checks
}
