// lib/strategy-test/findingSchema.mjs
import { validateDestinationFragment } from './runnerPaths.mjs'

export const REQUIRED_FINDING_FIELDS = Object.freeze([
  'captured_at',
  'type',
  'surface',
  'proposed_destination',
  'evidence',
  'finding',
  'snippet',
])

// A stale record is a CONTROL record, not durable knowledge: it exists only to name an
// earlier finding whose claim this run has just contradicted. `stale` is deliberately
// absent from DURABLE_TYPES (findingPromotion.mjs), so it is never rendered as a snippet.
// The id reference is mandatory because suppression is by explicit id ONLY — a correction
// that cannot name its target is review material, never a licence to guess at one.
export const STALE_TYPE = 'stale'
export const STALE_REQUIRED_FIELDS = Object.freeze(['supersedes_finding_id'])

function missingField(field) {
  const err = new Error(`missing required field: ${field}`)
  err.code = 'MISSING_REQUIRED_FIELD'
  err.field = field
  return err
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

// `:local:` is the marker the executor prompt (scenarioRunner.mjs) teaches for ids the
// EXECUTOR assigns itself. It deliberately appears in neither of the two machine-minted
// namespaces — committer ids are `<unit_id>:<gen>:<seq>` (findingId.mjs) and back-filled
// ids are `backfill-<runId>:<index>:0` (findingBackfill.mjs) — so it is an unambiguous
// discriminator for "this string came from an LLM".
const SELF_ASSIGNED_MARKER = ':local:'

function invalidFindingId(findingId, detail) {
  const err = new Error(`invalid finding_id "${findingId}": ${detail}`)
  err.code = 'INVALID_FINDING_ID'
  err.field = 'finding_id'
  return err
}

// Pure. Ingest gate for self-assigned ids.
//
// Presence/trim was the ONLY check, so any string was accepted. That matters because all
// lanes of a parallel run append to one shared findings.jsonl and the stale-correction
// resolver indexes finding_ids across the whole file: an id is a capability to name — and
// therefore to suppress — a record. Holding self-assigned ids to `<unit_id>:local:<n>:<m>`
// means an executor can only mint ids inside its own unit's namespace, so a correction it
// writes cannot even SPELL another unit's finding. (staleCorrections' `cross_unit` reason
// is the matching gate on the resolver side; this one keeps the forged id out of the file
// in the first place.)
function validateSelfAssignedId(findingId, unitId) {
  if (!findingId.includes(SELF_ASSIGNED_MARKER)) return findingId
  if (!unitId) throw invalidFindingId(findingId, 'self-assigned ids require a unit_id to be scoped to')
  const expected = new RegExp(`^${escapeRegExp(unitId)}:local:\\d+:\\d+$`)
  if (!expected.test(findingId)) {
    throw invalidFindingId(findingId, `self-assigned ids must match <unit_id>:local:<generation>:<sequence> for unit "${unitId}"`)
  }
  return findingId
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function validateFindingPayload(raw) {
  const payload = raw && typeof raw === 'object' ? raw : {}
  // Start from a shallow copy so unknown fields (finding_id, severity, …) survive.
  const out = { ...payload }
  for (const field of REQUIRED_FINDING_FIELDS) {
    const trimmed = trimString(payload[field])
    if (!trimmed) throw missingField(field)
    out[field] = trimmed
  }
  if (out.type === STALE_TYPE) {
    for (const field of STALE_REQUIRED_FIELDS) {
      const trimmed = trimString(payload[field])
      if (!trimmed) throw missingField(field)
      out[field] = trimmed
    }
  }
  const findingId = trimString(payload.finding_id)
  if (findingId) out.finding_id = validateSelfAssignedId(findingId, trimString(payload.unit_id))
  out.proposed_destination = validateDestinationFragment(out.proposed_destination)
  return out
}

export const FINDING_JSON_EXAMPLE = Object.freeze(validateFindingPayload({
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'library',
  proposed_destination: 'domain-skills/library/pause.md',
  evidence: 'scenario screenshot and observation',
  finding: 'Pause is absent in consumption mode.',
  snippet: 'Open the More menu; Pause is not present.',
  why: 'Prevents repeated searches for an unavailable action.',
}))
