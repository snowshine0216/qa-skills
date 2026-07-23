// Deterministic typed redaction and secret scanning for committed benchmark replays
// (plan File Map; Task 1). Composes, in order:
//   1. lib/redaction.mjs redactEvidence/redactEvidenceObject (shared persisted-evidence
//      redaction: credentials-in-URLs, bearer/auth headers, labs hosts, internal IPs);
//   2. NEW typed stable placeholders — credential / token / host / private-URL /
//      atlassian-URL / GUID / object-ID values become `<HOST_1>`, `<GUID_3>`, ...
//      numbered by first appearance and stable per input value (a caller-supplied
//      redactionMap carries assignments across the files of one fixture so the same
//      value always gets the same placeholder — that map holds RAW values and must
//      never be committed). Figma share-token query params (`?t=...`/`&t=...`) are
//      redacted as a TOKEN in place, leaving the figma.com file path/node-id intact;
//      `*.atlassian.net` wiki/Jira URLs are redacted whole as ATLASSIAN_URL since the
//      space/page path itself is the org-private part;
//   3. a secret-scan gate (lib/strategy-test/findingPromotion.mjs containsSecret plus
//      residual host/IP/credential patterns) over the sanitized text — any finding
//      means the output must NOT be committed;
//   4. sha256 over the exact sanitized bytes.
// Pure: never mutates input or redactionMap.
import { createHash } from 'node:crypto'
import { redactEvidence, redactEvidenceObject } from '../../../../lib/redaction.mjs'
import { containsSecret } from '../../../../lib/strategy-test/findingPromotion.mjs'

const TYPED_PATTERNS = [
  ['TOKEN', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g],
  ['TOKEN', /\bgh[pous]_[A-Za-z0-9]{10,}\b/g],
  // Figma share-token query param (?t=... or &t=...): redact only the token value so
  // the figma.com file path / node-id query stay intact for readability.
  ['TOKEN', /(?<=\bfigma\.com\/[^\s"')\]]*[?&]t=)[A-Za-z0-9_-]+/g],
  ['CREDENTIAL', /(?<=\b(?:pass(?:word|wd)?|pwd|secret)\s*[:=]\s*)[^\s"']+/gi],
  // Stage 1 (redactEvidence) rewrites bare internal IPs to [REDACTED_IP] before this
  // stage runs, so an IP-hosted private URL arrives as http://[REDACTED_IP]:port/...
  ['PRIVATE_URL', /\bhttps?:\/\/(?:(?:\d{1,3}\.){3}\d{1,3}|\[REDACTED_IP\])(?::\d+)?(?:\/[^\s"')\]]*)?/g],
  ['PRIVATE_URL', /\bhttps?:\/\/[\w.-]*(?:labs\.microstrategy\.com|\.internal)(?::\d+)?(?:\/[^\s"')\]]*)?/gi],
  // Confluence personal-space wiki URLs and Jira browse URLs on any *.atlassian.net
  // tenant: whole-URL placeholder (unlike the Figma token above, the space/page path
  // itself is the identifying, org-private part here, not just one query value).
  ['ATLASSIAN_URL', /\bhttps?:\/\/[\w-]+\.atlassian\.net(?:\/[^\s"')\]]*)?/gi],
  ['HOST', /\btec-[a-z]-\d{5,}(?:\.[\w.-]+)?\b/gi],
  ['HOST', /\b[\w-]+\.labs\.microstrategy\.com\b/gi],
  ['HOST', /\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}(?::\d+)?\b/g],
  ['GUID', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi],
  ['OBJECT_ID', /\b[0-9A-F]{32}\b/gi],
]

// Residual patterns scanned AFTER redaction+placeholders. Sanitized artifacts already
// carry `[REDACTED*]` tokens and `<TYPE_n>` placeholders; those are stripped (together
// with their `key:` prefixes) so properly-neutralized text cannot re-trigger the gate.
const RESIDUAL_PATTERNS = [
  ['internal_host', /\b[\w-]+\.labs\.microstrategy\.com\b/i],
  ['internal_ip', /\b(?:10|192\.168)(?:\.\d{1,3}){2,3}\b/],
  ['credential_assignment', /\b(?:pass(?:word|wd)?|pwd)[ \t]*[:=][ \t]*[^\s]+/i],
  ['guid', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
]

function stripNeutralizedTokens(text) {
  return text
    .replace(/\bBearer \[REDACTED\]/g, ' ')
    .replace(/[\w-]+\s*:\s*\[REDACTED\]/g, ' ')
    .replace(/\[REDACTED[_A-Z]*\]/g, ' ')
    .replace(/<[A-Z][A-Z_]*_\d+>/g, ' ')
}

// Pure. Findings name the pattern only — never the matched secret bytes.
export function scanForSecrets(text) {
  if (typeof text !== 'string' || text === '') return []
  const scannable = stripNeutralizedTokens(text)
  const residual = RESIDUAL_PATTERNS
    .filter(([, pattern]) => pattern.test(scannable))
    .map(([name]) => ({ pattern: name, source: 'residual' }))
  return containsSecret(scannable)
    ? [{ pattern: 'containsSecret', source: 'findingPromotion' }, ...residual]
    : residual
}

function nextPlaceholder(type, map) {
  const used = Object.values(map).filter((p) => p.startsWith(`<${type}_`)).length
  return `<${type}_${used + 1}>`
}

// Pure fold: returns { text, map } with map extended by newly assigned values.
function applyTypedPlaceholders(text, map) {
  return TYPED_PATTERNS.reduce(({ text: acc, map: accMap }, [type, pattern]) => {
    let nextMap = accMap
    const replaced = acc.replace(new RegExp(pattern.source, pattern.flags), (match) => {
      if (!nextMap[match]) nextMap = { ...nextMap, [match]: nextPlaceholder(type, nextMap) }
      return nextMap[match]
    })
    return { text: replaced, map: nextMap }
  }, { text, map })
}

function sanitizeStrings(value, map) {
  if (typeof value === 'string') return applyTypedPlaceholders(value, map)
  if (Array.isArray(value)) {
    return value.reduce(({ text: items, map: accMap }, item) => {
      const out = sanitizeStrings(item, accMap)
      return { text: [...items, out.text], map: out.map }
    }, { text: [], map })
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce(({ text: obj, map: accMap }, [key, item]) => {
      const out = sanitizeStrings(item, accMap)
      return { text: { ...obj, [key]: out.text }, map: out.map }
    }, { text: {}, map })
  }
  return { text: value, map }
}

function canonicalBytes(sanitized) {
  return typeof sanitized === 'string' ? sanitized : `${JSON.stringify(sanitized, null, 2)}\n`
}

// Pure: never mutates input or redactionMap.
// Returns { sanitized, redactions, secretFindings, sha256 }; `redactions` is a NEW
// value→placeholder map (input map spread + new assignments) for cross-file reuse.
export function sanitizeFixture(input, redactionMap = {}) {
  const redacted = typeof input === 'string' ? redactEvidence(input) : redactEvidenceObject(input)
  const { text: sanitized, map: redactions } = sanitizeStrings(redacted, { ...redactionMap })
  const bytes = canonicalBytes(sanitized)
  return {
    sanitized,
    redactions,
    secretFindings: scanForSecrets(bytes),
    sha256: createHash('sha256').update(bytes, 'utf8').digest('hex'),
  }
}
