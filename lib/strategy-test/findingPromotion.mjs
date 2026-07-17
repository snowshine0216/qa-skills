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
