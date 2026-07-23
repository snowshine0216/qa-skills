// Task 3: pure parse/validation of coverage_ledger_<KEY>.json risk_vectors[] rows.
// The diagnosis-baseline misses this contract must represent are interaction-shaped
// (precondition -> transition -> observable oracle on a concrete coordinate) — e.g.
// "outline mode x hierarchical checkbox toggle x actual sort behavior" or
// "search -> folder switch" — so a category-only row ("test sorting regression",
// no shape at all) is invalid at ANY priority, and P0/P1 rows must carry the full
// shape. Cross-artifact resolution lives in riskLedgerValidation.mjs; canonical
// ids live in semanticId.mjs. No I/O here.
import { EVIDENCE_STATES } from './evidenceStateContract.mjs'
import { riskVectorSemanticId } from './semanticId.mjs'

export const RISK_VECTOR_KINDS = Object.freeze([
  'state-transition',
  'boundary',
  'option-membership',
  'shared-dependency',
  'platform',
  'persistence',
  'negative-visibility',
])

export const RISK_PRIORITIES = Object.freeze(['P0', 'P1', 'P2', 'P3'])

export const RISK_EVIDENCE_STATUSES = Object.freeze(Object.values(EVIDENCE_STATES))

export const WORKSTATION_ROUTES = Object.freeze(['workstation_via_webstation', 'workstation_native_editor'])

const ORACLE_PLACEHOLDERS = new Set(['', '—', '-', '--', 'n/a', 'na', 'none', 'tbd', 'todo'])

const trimmed = (value) => String(value ?? '').trim()
const stringList = (value) => (Array.isArray(value) ? value.map(trimmed).filter((v) => v.length > 0) : [])

// Pure: a defensively-normalized copy — list fields default to [], strings trimmed.
export function normalizeRiskVector(row = {}) {
  return {
    ...row,
    id: trimmed(row.id) || undefined,
    display_id: trimmed(row.display_id) || undefined,
    kind: trimmed(row.kind),
    priority: trimmed(row.priority),
    oracle: trimmed(row.oracle),
    source_refs: stringList(row.source_refs),
    preconditions: stringList(row.preconditions),
    transitions: stringList(row.transitions),
    boundaries: stringList(row.boundaries),
    coordinates: stringList(row.coordinates),
    fixture_capabilities: stringList(row.fixture_capabilities),
    change_ids: stringList(row.change_ids),
  }
}

export function hasObservableOracle(row) {
  return !ORACLE_PLACEHOLDERS.has(normalizeRiskVector(row).oracle.toLowerCase())
}

// Category-only: nothing but a capability label — no precondition, no transition,
// no boundary. "Nearby coverage is not a reproduction oracle" (Diagnosis Baseline).
export function isCategoryOnlyRiskVector(row) {
  const r = normalizeRiskVector(row)
  return r.preconditions.length === 0 && r.transitions.length === 0 && r.boundaries.length === 0
}

function validateIdentityFields(r, fail) {
  if (!RISK_VECTOR_KINDS.includes(r.kind)) fail(`kind "${r.kind}" is not one of the seven risk-vector kinds`)
  if (!RISK_PRIORITIES.includes(r.priority)) fail(`priority "${r.priority}" is not one of ${RISK_PRIORITIES.join('/')}`)
  if (r.id !== undefined && !/^risk_[0-9a-f]{8}$/.test(r.id)) fail(`id "${r.id}" is not a canonical risk_<8-hex> semantic id`)
  if (r.display_id !== undefined && !/^RISK-\d+$/.test(r.display_id)) fail(`display_id "${r.display_id}" is not a RISK-<n> ordinal`)
  if (r.source_refs.length === 0) fail('source_refs is empty — every risk needs evidence provenance')
  if (r.coordinates.length === 0) fail('coordinates is empty — every risk names at least one Surface coordinate')
  if (!hasField(r, 'evidence_status')) {
    fail(`evidence_status is required and must be one of ${RISK_EVIDENCE_STATUSES.join('/')}`)
  } else if (!RISK_EVIDENCE_STATUSES.includes(trimmed(r.evidence_status))) {
    fail(`evidence_status "${r.evidence_status}" is not one of ${RISK_EVIDENCE_STATUSES.join('/')}`)
  }
  if (hasField(r, 'workstation_route') && !WORKSTATION_ROUTES.includes(trimmed(r.workstation_route))) {
    fail(`workstation_route "${r.workstation_route}" is not one of ${WORKSTATION_ROUTES.join('/')}`)
  }
}

const hasField = (row, key) => row[key] !== undefined && row[key] !== null && trimmed(row[key]) !== ''

function validateInteractionShape(r, fail) {
  if (isCategoryOnlyRiskVector(r)) {
    fail('category-only row (no precondition -> transition -> oracle shape) — name the concrete state, transition, or boundary')
  }
  const isBlockingPriority = r.priority === 'P0' || r.priority === 'P1'
  if (isBlockingPriority && r.transitions.length === 0) fail(`${r.priority} row has no transition`)
  if (isBlockingPriority && r.preconditions.length === 0) fail(`${r.priority} row has no precondition`)
  if (!hasObservableOracle(r)) fail(`oracle "${r.oracle}" is not an observable outcome`)
}

// Pure: one row's failures ([] = valid). `label` prefixes messages for aggregation.
export function validateRiskVector(row, { label } = {}) {
  const r = normalizeRiskVector(row)
  const failures = []
  const prefix = label || r.display_id || r.id || 'risk row'
  const fail = (message) => failures.push(`${prefix}: ${message}`)
  validateIdentityFields(r, fail)
  validateInteractionShape(r, fail)
  return failures
}

// Pure: whole-collection validation — per-row rules plus semantic-identity and
// display-ordinal uniqueness (two rows collapsing to one identity is a dedupe bug).
export function validateRiskVectors(rows) {
  if (!Array.isArray(rows)) return { ok: false, failures: ['risk_vectors must be an array'] }
  const failures = rows.flatMap((row, index) => validateRiskVector(row, { label: trimmed(row?.display_id) || `risk_vectors[${index}]` }))
  const seenSemantic = new Map()
  const seenDisplay = new Map()
  rows.forEach((row, index) => {
    const semantic = riskVectorSemanticId(normalizeRiskVector(row))
    if (seenSemantic.has(semantic)) failures.push(`risk_vectors[${index}] duplicates the semantic identity of risk_vectors[${seenSemantic.get(semantic)}] (${semantic})`)
    else seenSemantic.set(semantic, index)
    const display = trimmed(row?.display_id)
    if (display) {
      if (seenDisplay.has(display)) failures.push(`risk_vectors[${index}] reuses display_id ${display} already used by risk_vectors[${seenDisplay.get(display)}]`)
      else seenDisplay.set(display, index)
    }
  })
  return { ok: failures.length === 0, failures }
}

// Pure: extract the risk machinery from a parsed coverage_ledger_<KEY>.json.
// A legacy ledger (no risk_vectors key) parses to riskVectors: null so callers
// can tell "not emitted" apart from "emitted empty".
export function parseRiskLedgerJson(ledgerJson = {}) {
  const doc = ledgerJson && typeof ledgerJson === 'object' ? ledgerJson : {}
  const universe = doc.coordinate_universe && typeof doc.coordinate_universe === 'object' ? doc.coordinate_universe : {}
  return {
    riskVectors: Array.isArray(doc.risk_vectors) ? doc.risk_vectors : null,
    idMigrations: Array.isArray(doc.id_migrations) ? doc.id_migrations : [],
    changeDispositions: Array.isArray(doc.change_dispositions) ? doc.change_dispositions : [],
    contradictions: Array.isArray(doc.contradictions) ? doc.contradictions : [],
    coordinateDispositions: Array.isArray(doc.coordinate_dispositions) ? doc.coordinate_dispositions : [],
    coordinateUniverse: {
      supported: stringList(universe.supported),
      evidence_named: stringList(universe.evidence_named),
    },
  }
}
