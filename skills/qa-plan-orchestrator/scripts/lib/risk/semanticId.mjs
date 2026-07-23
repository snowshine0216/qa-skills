// Task 3 (plan-constraints.md "Use deterministic semantic IDs for risks, checks,
// campaigns, and feedback probes; sequential ordinals are display-only"): canonical
// content-addressed IDs. Identity is the NORMALIZED tuple — arrays sorted, strings
// trimmed/lowercased/whitespace-collapsed — so reordered-but-equivalent inputs
// converge on one ID, while a changed transition (or a changed oracle KIND, not a
// same-kind rewording) mints a new ID. Pure module: node:crypto hashing only, no I/O.
import { createHash } from 'node:crypto'

// Prefixes shared with Tasks 6-7 (checks/campaigns/feedback probes reuse semanticIdFor).
export const SEMANTIC_ID_PREFIXES = Object.freeze(['risk', 'check', 'campaign', 'probe'])

export const SEMANTIC_ID_RE = /^[a-z]+_[0-9a-f]{8}$/

const normalizeString = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

const normalizeValue = (value) => (Array.isArray(value)
  ? value.map(normalizeString).filter((v) => v.length > 0).sort()
  : normalizeString(value))

// semanticIdFor: `<prefix>_<first 8 hex of sha256(canonical JSON of normalized parts)>`.
// Parts keys are sorted so property insertion order never changes the ID.
export function semanticIdFor(prefix, parts = {}) {
  const canonical = Object.keys(parts)
    .sort()
    .map((key) => [key, normalizeValue(parts[key])])
  const digest = createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
  return `${prefix}_${digest.slice(0, 8)}`
}

// Deterministic first-match oracle-kind classifier. The oracle KIND (not its exact
// wording) is part of a risk's identity, so a same-kind rewording keeps the ID while
// a shift in what the oracle observes (e.g. render -> ordering) mints a new one.
// An explicit oracle_kind always wins over text classification.
const ORACLE_KIND_RULES = [
  ['negative-visibility', /\babsent\b|\bhidden\b|\bnot\b[^.]*\b(appear|shown|present|displayed|offered|listed)\b|no longer\b/i],
  ['error-absence', /\bno\b[^.]*\b(error|crash)\b|\bwithout\b[^.]*\b(error|crash)\b|error[- ]free/i],
  ['persistence', /persist|restor|retain|remember|surviv|re-?open/i],
  ['ordering', /\border(ed|ing)?\b|\bsort(ed|s)?\b|\bsequence\b|\branking\b/i],
  ['membership', /\b(contains?|includes?|offers?|lists?)\b|\bmembership\b/i],
  ['render', /\brender(s|ed|ing)?\b|\bdisplay(s|ed)?\b|\bappears?\b|\bvisible\b|\bshows?\b/i],
]

export function classifyOracleKind(oracleText, explicitKind = null) {
  const explicit = normalizeString(explicitKind)
  if (explicit) return explicit
  const text = normalizeString(oracleText)
  const matched = ORACLE_KIND_RULES.find(([, re]) => re.test(text))
  return matched ? matched[0] : 'observable-state'
}

// riskVectorSemanticId: identity = (kind, source refs, coordinates, transitions,
// oracle kind). Priority/boundaries/preconditions/display_id are deliberately
// EXCLUDED — re-prioritizing or annotating a risk never re-keys it.
export function riskVectorSemanticId(row = {}) {
  return semanticIdFor('risk', {
    kind: row.kind,
    source_refs: row.source_refs || [],
    coordinates: row.coordinates || [],
    transitions: row.transitions || [],
    oracle_kind: classifyOracleKind(row.oracle, row.oracle_kind),
  })
}

const isWellFormedRiskId = (id) => typeof id === 'string' && /^risk_[0-9a-f]{8}$/.test(id)
const isDisplayOrdinal = (id) => typeof id === 'string' && /^RISK-\d+$/.test(id)

// nextAvailableOrdinal: the first `RISK-<n>` at or after `cursor` not already in
// `used`. Pure/recursive — no mutation.
function nextAvailableOrdinal(cursor, used) {
  const candidate = `RISK-${cursor}`
  return used.has(candidate) ? nextAvailableOrdinal(cursor + 1, used) : { candidate, cursor }
}

// assignDisplayOrdinals: one ordinal per row, index-aligned. An agent-written,
// well-formed ordinal is kept verbatim; every other row gets the next `RISK-<n>`
// NOT already taken by a written ordinal — ordinals are display-only, so renumbering
// the fallback around them is safe and avoids minting a duplicate that then trips the
// display-ordinal-uniqueness gate (e.g. rows [{display_id:'RISK-2'}, {none}] must not
// both become 'RISK-2'). Pure: folds a running {used, cursor} pair, no mutation.
function assignDisplayOrdinals(rows) {
  const written = rows.filter((row) => isDisplayOrdinal(row?.display_id)).map((row) => row.display_id)
  const seed = { assigned: [], used: new Set(written), cursor: 1 }
  return rows.reduce((acc, row) => {
    if (isDisplayOrdinal(row?.display_id)) return { ...acc, assigned: [...acc.assigned, row.display_id] }
    const { candidate, cursor } = nextAvailableOrdinal(acc.cursor, acc.used)
    return { assigned: [...acc.assigned, candidate], used: new Set([...acc.used, candidate]), cursor: cursor + 1 }
  }, seed).assigned
}

// reconcileRiskVectorIds: assign every row its canonical semantic ID and keep
// ordinals display-only. When an agent-written, well-formed risk_ id disagrees with
// the recomputed canonical id (the row's transition/oracle-kind was refined after
// the id was minted), emit an id_migrations[] row instead of silently re-keying.
// Pure: returns new rows; never mutates input.
export function reconcileRiskVectorIds({ rows = [] } = {}) {
  const displayOrdinals = assignDisplayOrdinals(rows)
  const reconciled = rows.map((row, index) => ({
    row: {
      ...row,
      id: riskVectorSemanticId(row),
      display_id: displayOrdinals[index],
    },
    writtenId: row?.id,
  }))
  const idMigrations = reconciled
    .filter(({ row, writtenId }) => isWellFormedRiskId(writtenId) && writtenId !== row.id)
    .map(({ row, writtenId }) => ({
      from_id: writtenId,
      to_id: row.id,
      reason: 'semantic refinement — canonical id recomputed from normalized kind/source refs/coordinates/transitions/oracle kind',
    }))
  return { rows: reconciled.map(({ row }) => row), idMigrations }
}
