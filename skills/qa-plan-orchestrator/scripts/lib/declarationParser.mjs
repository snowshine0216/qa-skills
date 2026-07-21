// The T0 operator-declaration grammar, extracted from featureTypeRouting.mjs
// (batch-1 decomposition). Pure: no I/O, no logging, no mutation. Parses the
// FQPO_FEATURE_TYPE invocation-channel string into decision fields; the
// caller (featureTypeRouting.mjs's resolveFeatureDecision) is the only place
// that turns the parsed fields into a finalized decision.
import { VALID_FEATURE_TYPES, DECLARABLE_APPLICABILITY, isSafeCapabilitySlug, SAFE_SLUG_RE } from './referenceHashing.mjs'

// capability_matrix / capability_matrix_rejected are the only reserved fields
// that do not describe the TWO-FIELD decision itself
// (feature_type/capability_applicability) — they are Task 5's discovery
// ANSWER channel: capabilityDiscovery.mjs proposes a candidate, and the
// operator either ratifies it (capability_matrix=<slug>) or declines it
// (capability_matrix_rejected=<slug>), by re-declaring with the field
// appended in this SAME fixed reserved-field order. Both ride in the SAME
// declaration string as the decision so there is exactly one declaration
// grammar, never a second parallel one — decisionContext.mjs is the only
// place that reads either back out (turning them into a
// parityMapStore.associateCapabilityArticle() / recordCapabilityDiscoveryRejection()
// call); neither ever becomes part of the `decision` object
// finalizeDecision/resolveFeatureDecision return.
//
// ORDER IS LOAD-BEARING in the regex, not just in RESERVED_FIELDS:
// `capability_matrix` is a strict PREFIX of `capability_matrix_rejected`, so
// the longer alternative MUST come first. JS regex alternation is ordered and
// first-match-wins; with the short one first, `capability_matrix_rejected=x`
// would tokenize as field `capability_matrix` with a mangled value. (It
// happens to survive the swap today because the short alternative also
// requires a literal `=` immediately after, which `_rejected` fails — but
// relying on that coincidence is exactly the kind of thing that breaks when
// someone later adds `capability_matrix_note`. Pinned by a test.)
const RESERVED_FIELDS = ['feature_type', 'legacy_reference', 'capability_applicability', 'capability_matrix', 'capability_matrix_rejected']
const RESERVED_FIELD_RE = /\b(feature_type|legacy_reference|capability_applicability|capability_matrix_rejected|capability_matrix)=/g

const FRIENDLY_FORMS = [
  { re: /^parity of\s+(.+)$/i, type: 'parity-port', ref: (m) => m[1].trim() },
  { re: /^parity-port(?:\s*:\s*(.+))?$/i, type: 'parity-port', ref: (m) => (m[1] || '').trim() || null },
  { re: /^enhancement$/i, type: 'enhancement', ref: () => null },
  { re: /^net-new$/i, type: 'net-new', ref: () => null },
  { re: /^new feature$/i, type: 'net-new', ref: () => null }, // run.sh-documented alias
]

function unparseable(s, extra = '') {
  return new Error(
    `T0_DECLARATION_UNPARSEABLE: "${s}" is not a feature-type declaration${extra ? ` (${extra})` : ''}. ` +
    `Accepted: "parity of <ref>" | "parity-port[: <ref>]" | "enhancement" | "net-new" | "new feature" | ` +
    `"feature_type=<${VALID_FEATURE_TYPES.join('|')}> [legacy_reference=<ref>] [capability_applicability=${DECLARABLE_APPLICABILITY.join('|')}] [capability_matrix=<slug> | capability_matrix_rejected=<slug>]"`,
  )
}

// Strict reserved-field tokenizer: fields appear at most once, in fixed order,
// with no unknown/trailing reserved-field text. A legacy_reference span ends
// immediately before the next reserved field. Deliberately NOT one permissive
// regex — Gap 1 was an unanchored substring test that decided on ordinary prose.
function parseCanonicalFields(s) {
  const hits = [...s.matchAll(RESERVED_FIELD_RE)].map((m) => ({
    name: m[1], start: m.index, valueStart: m.index + m[0].length,
  }))
  const names = hits.map((h) => h.name)
  if (new Set(names).size !== names.length) throw unparseable(s, 'a reserved field appears more than once')
  const order = names.map((n) => RESERVED_FIELDS.indexOf(n))
  if (order.some((v, i) => i > 0 && order[i - 1] >= v)) {
    throw unparseable(s, `reserved fields must appear in the order ${RESERVED_FIELDS.join(', ')}`)
  }

  const fields = Object.fromEntries(hits.map((h, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].start : s.length
    return [h.name, s.slice(h.valueStart, end).trim()]
  }))

  if (!VALID_FEATURE_TYPES.includes(fields.feature_type)) {
    throw unparseable(s, `feature_type must be one of ${VALID_FEATURE_TYPES.join('|')}`)
  }
  if (fields.capability_applicability !== undefined && !DECLARABLE_APPLICABILITY.includes(fields.capability_applicability)) {
    throw unparseable(s, `capability_applicability must be one of ${DECLARABLE_APPLICABILITY.join('|')}`)
  }
  for (const field of ['capability_matrix', 'capability_matrix_rejected']) {
    if (fields[field] !== undefined && !isSafeCapabilitySlug(fields[field])) {
      throw unparseable(s, `${field} must be a safe slug matching ${SAFE_SLUG_RE}`)
    }
  }
  if (fields.capability_matrix !== undefined && fields.capability_matrix_rejected !== undefined) {
    throw unparseable(s, 'capability_matrix and capability_matrix_rejected are mutually exclusive — accepting and rejecting a discovery candidate in one declaration is contradictory; declare exactly one')
  }
  return {
    feature_type: fields.feature_type,
    legacy_reference: fields.legacy_reference || null,
    capability_applicability: fields.capability_applicability ?? null,
    // Deliberately `undefined`, never `null`, when absent — every existing
    // exact-shape (`toEqual`) assertion on this function's return predates
    // these fields and omits them entirely; `toEqual` ignores undefined-valued
    // keys, so this stays byte-compatible with those callers.
    capability_matrix: fields.capability_matrix || undefined,
    capability_matrix_rejected: fields.capability_matrix_rejected || undefined,
  }
}

export function parseInvocationDeclaration(text) {
  const s = String(text || '').trim()
  if (!s) return null
  if (/^feature_type=/i.test(s)) return parseCanonicalFields(s)
  for (const form of FRIENDLY_FORMS) {
    const m = s.match(form.re)
    if (m) return { feature_type: form.type, legacy_reference: form.ref(m), capability_applicability: null }
  }
  throw unparseable(s)
}
