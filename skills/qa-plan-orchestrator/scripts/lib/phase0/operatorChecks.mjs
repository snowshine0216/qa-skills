// Producer for operator-requested checks (ADR 0037, user stories 3 and 14).
// The operator request (FQPO_REQUEST_FILE, captured at phase 0) may name checks
// the plan must carry, either as explicit `OP-<n>: <text>` lines or as bullets
// under an "Operator checks:" line. They are written to
// context/operator_checks_<KEY>.json; the v5 outline must place each one, and
// only under X-Func (outline gate).
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const EXPLICIT_RE = /^\s*(?:[-*]\s+)?(OP-[A-Za-z0-9]+)\s*[:\u2014-]\s*(\S.*?)\s*$/
const HEADING_RE = /^\s*(?:#+\s*)?operator checks?\s*:?\s*$/i
const BULLET_RE = /^\s*[-*]\s+(\S.*?)\s*$/

/** Pure: the OP- checks named in the operator request text, de-duplicated by id. */
export function extractOperatorChecks(text) {
  const checks = []
  let underHeading = false
  for (const line of String(text ?? '').split('\n')) {
    const explicit = EXPLICIT_RE.exec(line)
    if (explicit) { checks.push({ id: explicit[1], text: explicit[2] }); continue }
    if (HEADING_RE.test(line)) { underHeading = true; continue }
    const bullet = underHeading ? BULLET_RE.exec(line) : null
    if (bullet) checks.push({ id: null, text: bullet[1] })
    else if (line.trim()) underHeading = false
  }
  const used = new Set(checks.map((c) => c.id).filter(Boolean))
  let next = 1
  const named = checks.map((c) => {
    if (c.id) return c
    while (used.has(`OP-${next}`)) next += 1
    used.add(`OP-${next}`)
    return { id: `OP-${next}`, text: c.text }
  })
  const seen = new Set()
  return named.filter((c) => (seen.has(c.id) ? false : seen.add(c.id)))
}

export const operatorChecksPath = (runDir, featureId) => join(runDir, 'context', `operator_checks_${featureId}.json`)

/** I/O: write the run's operator checks; no file when the request names none. */
export async function writeOperatorChecks({ runDir, featureId, text }) {
  const checks = extractOperatorChecks(text)
  if (!checks.length) return []
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(operatorChecksPath(runDir, featureId), `${JSON.stringify({ schema_version: 1, feature_key: featureId, checks }, null, 2)}\n`, 'utf8')
  return checks
}
