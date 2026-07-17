// Decision model (2026-07-16 plan v5, ADR 0025 — supersedes ADR 0014's
// reliability tiers): a feature decision has two fields — feature_type (what kind
// of product change this is; DESCRIPTIVE only) and capability_applicability
// (must legacy KB/community/producthelp research run; the SOLE behavioral gate).
// Decisions come ONLY from the operator declaration channel (FQPO_FEATURE_TYPE)
// or the persisted parity-map shard. There is NO inference — neither ADR 0014's
// T2 (typed Jira parity link) nor T3 (keyword heuristic) survives. Undecided ->
// the caller halts and asks, once ever per feature.
//
// Every export here is PURE: no I/O, no logging, no mutation. Diagnostics are
// returned as data. The parity-map shard I/O boundary is parityMapStore.mjs.
import { createHash } from 'node:crypto'

export const VALID_FEATURE_TYPES = ['parity-port', 'enhancement', 'net-new']
export const VALID_APPLICABILITY = ['required', 'not-applicable', 'unconfirmed']

// A declaration may only assert a decidable applicability; "unconfirmed" is the
// absence of an answer, not an answer.
const DECLARABLE_APPLICABILITY = ['required', 'not-applicable']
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
const REFERENCE_HASH_RE = /^[a-f0-9]{64}$/
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/

export function defaultApplicability(featureType) {
  return featureType === 'net-new' ? 'not-applicable' : 'required'
}

// Pure: the canonical reference normalizer — lowercase, collapse internal
// whitespace, trim. Case/whitespace drift must not re-bind a capability slug.
export function normalizeReference(reference) {
  return String(reference ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Pure: binds a capability slug to the legacy reference it was researched from.
// Exactly a lowercase 64-hex SHA-256 of the normalized reference.
export function hashCapabilityReference(reference) {
  return createHash('sha256').update(normalizeReference(reference)).digest('hex')
}

export const isReferenceHash = (value) => typeof value === 'string' && REFERENCE_HASH_RE.test(value)
export const isSafeCapabilitySlug = (value) => typeof value === 'string' && SAFE_SLUG_RE.test(value)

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

const undecided = (source = 'none', diagnostics = []) => ({
  feature_type: null, legacy_reference: null, capability_applicability: 'unconfirmed',
  decided: false, source, diagnostics,
})

function finalizeDecision(fields, source, diagnostics) {
  const capability_applicability = fields.capability_applicability || defaultApplicability(fields.feature_type)
  if (!DECLARABLE_APPLICABILITY.includes(capability_applicability)) return undecided(source, diagnostics)
  return {
    feature_type: fields.feature_type,
    legacy_reference: fields.legacy_reference ?? null,
    capability_applicability,
    decided: true,
    source,
    diagnostics,
  }
}

// Pure: a persisted shard entry is ADOPTED only when both enums are valid. A
// corrupt entry is a halt (Gap 1: T1 copied feature_type verbatim, so a corrupt
// "parity-map" value became a decided type).
function validateMapEntry(entry) {
  if (!entry || !entry.feature_type) return { value: null, diagnostics: [] }
  if (!VALID_FEATURE_TYPES.includes(entry.feature_type)) {
    return { value: null, diagnostics: [{ code: 'PARITY_MAP_INVALID_FEATURE_TYPE', value: entry.feature_type }] }
  }
  if (entry.capability_applicability !== undefined && !VALID_APPLICABILITY.includes(entry.capability_applicability)) {
    return { value: null, diagnostics: [{ code: 'PARITY_MAP_INVALID_APPLICABILITY', value: entry.capability_applicability }] }
  }
  if (entry.capability_applicability === 'unconfirmed') {
    return { value: null, diagnostics: [{ code: 'PARITY_MAP_APPLICABILITY_UNCONFIRMED', value: 'unconfirmed' }] }
  }
  return {
    value: {
      feature_type: entry.feature_type,
      legacy_reference: entry.legacy_reference || null,
      capability_applicability: entry.capability_applicability || null,
    },
    diagnostics: [],
  }
}

export function resolveFeatureDecision({ declaration, mapEntry } = {}) {
  const declared = parseInvocationDeclaration(declaration) // throws on unparseable non-empty input — never degrades
  if (declared) return finalizeDecision(declared, 'operator-declaration', [])
  const { value, diagnostics } = validateMapEntry(mapEntry)
  if (value) return finalizeDecision(value, 'parity-map', diagnostics)
  return undecided('none', diagnostics)
}

// Pure: a retained capability slug is INERT unless its binding matches the
// DECIDED reference (revision 22). A missing, malformed, or mismatched hash
// never substitutes for a real reference.
export function capabilityAssociationMatchesDecision(mapEntry, decision) {
  if (!mapEntry || !decision) return false
  if (decision.capability_applicability !== 'required') return false
  if (!isSafeCapabilitySlug(mapEntry.capability_matrix)) return false
  const decided = normalizeReference(decision.legacy_reference)
  if (!decided) return false
  const hash = mapEntry.capability_reference_hash
  if (hash !== undefined && hash !== null) {
    return isReferenceHash(hash) && hash === hashCapabilityReference(decided)
  }
  // Legacy (pre-hash) entry: usable only when its own stored reference matches.
  const stored = normalizeReference(mapEntry.legacy_reference)
  return Boolean(stored) && stored === decided
}

// Pure: a `required` decision is complete only through a non-empty new reference
// OR a reference-matching mapped article. This runs BEFORE persistence, so a
// null-reference correction can neither erase the old reference nor strand the
// fallback lane without a slug seed.
export function validateDecisionCompleteness({ decision, mapEntry } = {}) {
  if (!decision || !decision.decided) {
    return { ok: false, errors: [{ code: 'DECISION_UNDECIDED', message: 'no complete decided answer (declaration channel empty and no valid parity-map shard)' }] }
  }
  if (decision.capability_applicability === 'required'
    && !normalizeReference(decision.legacy_reference)
    && !capabilityAssociationMatchesDecision(mapEntry, decision)) {
    return {
      ok: false,
      errors: [{
        code: 'DECISION_REQUIRED_WITHOUT_REFERENCE',
        message: 'capability_applicability=required needs a non-empty legacy_reference, or a mapped capability article whose capability_reference_hash matches the decided reference',
      }],
    }
  }
  return { ok: true, errors: [] }
}

// Pure: accrete one feature's resolution into its shard entry (ADR 0019 merge
// semantics, per shard — immutable). A finalize re-persist of just the decision
// fields never drops additive fields (capability_matrix, sources).
export function mergeParityEntry(existing, patch) {
  return { ...(existing || {}), ...(patch || {}) }
}
