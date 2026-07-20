// lib/strategy-test/findingPromotion.mjs

// Must stay a superset of the type enum the executor prompt teaches (`"type":
// "selector | workflow | api | trap"`, scenarioRunner.mjs). A type that is taught
// but not listed here is a finding executors are instructed to capture and this
// gate then silently drops.
const DURABLE_TYPES = new Set(['selector', 'quirk', 'workflow', 'url', 'api', 'trap'])
const SECRET_PATTERNS = [/Bearer\s/i, /Set-Cookie:/i, /JSESSIONID=/i, /sessionid=/i, /eyJ/]
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const FENCE_LINE = /[ \t]*(?:`{3,}|~{3,}).*\n?/g

export function normalizeText(text) {
  if (typeof text !== 'string' || !text) return ''
  return text
    .toLowerCase()
    .replace(FENCE_LINE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function fingerprint(finding) {
  return normalizeText(`${finding.finding} ${finding.snippet}`)
}

export function containsSecret(text) {
  if (!text) return false
  return SECRET_PATTERNS.some((pattern) => pattern.test(text))
}

export function containsRunId(text, runId) {
  if (!text || !runId) return false
  const normalizedText = normalizeText(text)
  const normalizedId = runId.toLowerCase().trim()
  if (!normalizedId) return false
  if (normalizedId.length >= 8) return normalizedText.includes(normalizedId)
  const tokens = normalizedText.split(' ')
  return tokens.includes(normalizedId)
}

function freeTextBlob(finding) {
  return `${finding.finding} ${finding.snippet} ${finding.why ?? ''} ${finding.evidence}`
}

const FREE_TEXT_FIELDS = ['finding', 'snippet', 'why', 'evidence']
const RUN_ID_REPLACEMENT = 'an earlier run'

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Pure: the run_id occurrences `containsRunId` would reject, and only those. The two
// arms mirror its semantics exactly — a >=8-char id is matched as a substring, a
// shorter one only as a whole token — so scrubbing is guaranteed to satisfy the gate
// (an over-narrow pattern would leave a rejecting match behind; an over-broad one
// would mangle unrelated words, e.g. run_id "r1" inside "gr1d").
function runIdPattern(runId) {
  const escaped = escapeRegExp(runId.trim())
  return runId.trim().length >= 8
    ? new RegExp(escaped, 'gi')
    : new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'gi')
}

// Pure: `finding` with the one-off run_id removed from its free-text fields.
//
// The durable gate rejects any finding whose free text carries the run_id, and that
// rule is deliberate (spec: "Operational gate rules in v1") — a promoted doc must
// carry no one-off identifier. The rule's problem is not its intent but its reach:
// executors are instructed to cite evidence, and evidence names the run, so on a real
// run the gate discarded 139 of 147 findings — 123 of them durable claims whose only
// sin was a run-scoped *citation*.
//
// Scrubbing resolves that without weakening the gate. Callers strip the identifier
// BEFORE evaluating, so the text that reaches `evaluateFinding` — and, critically, the
// text written into the durable doc — genuinely contains no run_id. The gate is
// satisfied, not excused: a claim that is itself run-scoped still reads as run-scoped
// prose, and every other durable rule (secrets, UUIDs, type allowlist) is untouched,
// so scrubbing can never launder a non-durable finding into a durable one.
export function scrubRunId(finding, runId) {
  const trimmed = typeof runId === 'string' ? runId.trim() : ''
  if (!trimmed) return finding
  const pattern = runIdPattern(trimmed)
  return FREE_TEXT_FIELDS.reduce((acc, field) => {
    const value = acc[field]
    if (typeof value !== 'string') return acc
    const scrubbed = value.replace(pattern, RUN_ID_REPLACEMENT)
    return scrubbed === value ? acc : { ...acc, [field]: scrubbed }
  }, finding)
}

function gateDurable(finding, runId) {
  if (!DURABLE_TYPES.has(finding.type)) return false
  const blob = freeTextBlob(finding)
  if (containsSecret(blob)) return false
  if (containsRunId(blob, runId)) return false
  if (UUID_PATTERN.test(blob)) return false
  return true
}

function gateActionable(finding) {
  return typeof finding.snippet === 'string' && finding.snippet.trim().length > 0
}

function gateScoped(finding) {
  const frag = finding.proposed_destination
  if (typeof frag !== 'string' || !frag.endsWith('.md')) return false
  if (frag.startsWith('/') || frag.includes('\\') || frag.split('/').includes('..')) return false
  return true
}

function gateNonObvious(finding, destinationContent) {
  if (destinationContent === null || destinationContent === undefined) return true
  return !normalizeText(destinationContent).includes(fingerprint(finding))
}

export function evaluateFinding({ finding, runId, destinationContent }) {
  if (!gateDurable(finding, runId)) return { promotable: false, reason: 'not_durable' }
  if (!gateActionable(finding)) return { promotable: false, reason: 'not_actionable' }
  if (!gateScoped(finding)) return { promotable: false, reason: 'not_scoped' }
  if (!gateNonObvious(finding, destinationContent)) return { promotable: false, reason: 'not_non_obvious' }
  return { promotable: true }
}

// Re-exported so findingPromotion stays the single import surface for promotion
// decisions; the implementation lives apart to keep both modules under the size bar.
export { resolveStaleCorrections } from './staleCorrections.mjs'
