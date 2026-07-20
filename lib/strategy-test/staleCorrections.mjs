// lib/strategy-test/staleCorrections.mjs
//
// A `stale` finding is a CONTROL record: later in a run an executor observes something
// that contradicts a claim it captured earlier, and says so by naming that earlier
// finding_id. Both records are then taken out of promotion, so the now-false claim
// cannot become durable knowledge and the correction cannot masquerade as one.
import { STALE_TYPE } from './findingSchema.mjs'

// Pure: the audit-trail slice of a resolver result — everything except `candidates`,
// which is the working set rather than something worth reviewing.
export function staleReviewOf({ corrections, invalidCorrections, suppressedFindingIds }) {
  return { corrections, invalidCorrections, suppressedFindingIds }
}

// Pure: why each suppressed finding never reached the durable gate, so the skip
// accounting stays complete instead of the record simply vanishing from the report.
export function staleSkipEntries({ corrections, invalidCorrections, suppressedFindingIds }) {
  const correctionIds = new Set(corrections.map((c) => c.finding_id))
  const invalidIds = new Set(invalidCorrections.map((c) => c.finding_id))
  const reasonFor = (id) => {
    if (correctionIds.has(id)) return 'stale_correction'
    if (invalidIds.has(id)) return 'invalid_stale_correction'
    return 'superseded_by_stale'
  }
  return suppressedFindingIds.map((finding_id) => ({ finding_id, reason: reasonFor(finding_id) }))
}

function isStale(entry) {
  return Boolean(entry) && typeof entry === 'object' && entry.type === STALE_TYPE
}

function trimmedTargetId(entry) {
  return typeof entry.supersedes_finding_id === 'string' ? entry.supersedes_finding_id.trim() : ''
}

// The unit a record belongs to. Records predating unit tagging have none; they all read
// as the same empty unit, which is exactly the single-unit world this gate must not break.
function unitOf(entry) {
  return typeof entry?.unit_id === 'string' ? entry.unit_id.trim() : ''
}

// Positions (not just presence) so ordering and ambiguity are both decidable.
function indexFindingIds(list) {
  return list.reduce((acc, entry, index) => {
    const id = entry?.finding_id
    if (id == null) return acc
    return acc.set(id, [...(acc.get(id) ?? []), index])
  }, new Map())
}

function projectCorrection(entry, reason) {
  const base = {
    finding_id: entry.finding_id,
    supersedes_finding_id: trimmedTargetId(entry) || undefined,
    captured_at: entry.captured_at,
    finding: entry.finding,
    evidence: entry.evidence,
  }
  return Object.freeze(reason ? { ...base, reason } : base)
}

// Relation validity is decided by EXPLICIT ID ONLY. There is deliberately no text
// comparison here: a correction that cannot name a resolvable earlier finding is review
// material, never a licence to guess which claim it meant. Inferring the target by
// fingerprint/normalizeText would let a vague correction silently delete an unrelated
// durable finding that happened to read similarly — a worse failure than the one this
// resolver exists to fix.
//
// "Earlier" is position in the run's append-ordered findings list, not captured_at:
// captured_at is executor-supplied and can tie or skew, while append order is the
// run's own record of what was known when.
function classifyTarget(entry, index, idIndex, list) {
  const target = trimmedTargetId(entry)
  if (!target) return { reason: 'missing_target' }
  if (target === entry.finding_id) return { reason: 'self_reference' }
  const positions = idIndex.get(target) ?? []
  if (positions.length === 0) return { reason: 'missing_target' }
  // Cross-unit gate, BEFORE the ambiguity check. Every lane of a parallel run appends to
  // one findings.jsonl and indexFindingIds spans the whole file, so without this a `stale`
  // record from unit sc-B could name sc-A's finding_id and delete sc-A's durable claim —
  // and be recorded as a VALID correction, so the audit trail vouched for the forgery.
  // A correction may only supersede a finding from its OWN unit.
  //
  // The filter runs first so a forged id cannot ride the duplicate_target path either:
  // that reason suppresses EVERY claimant, so one forged record naming a coincidentally
  // shared id would take out several unrelated units' claims. Restricting to same-unit
  // positions means duplicate_target now means only what it says — ambiguity WITHIN a
  // unit. Untagged legacy records read as the same (empty) unit on both sides, so the
  // pre-existing single-unit behaviour is unchanged.
  const ownUnit = unitOf(entry)
  const sameUnit = positions.filter((position) => unitOf(list[position]) === ownUnit)
  if (sameUnit.length === 0) return { reason: 'cross_unit' }
  // Ambiguous: we cannot tell WHICH claim was invalidated, so promote none of them.
  if (sameUnit.length > 1) return { reason: 'duplicate_target', targetPositions: sameUnit }
  if (sameUnit[0] > index) return { reason: 'forward_reference' }
  return { targetPositions: sameUnit }
}

function classifyCorrections(list, idIndex) {
  return list.reduce((acc, entry, index) => {
    if (!isStale(entry)) return acc
    const { reason, targetPositions = [] } = classifyTarget(entry, index, idIndex, list)
    const record = projectCorrection(entry, reason)
    // A forward or missing target stays promotable — the correction failed to invalidate
    // it. A duplicate target is ambiguous, so every claimant is suppressed.
    const suppress = !reason || reason === 'duplicate_target' ? [index, ...targetPositions] : [index]
    return {
      valid: reason ? acc.valid : [...acc.valid, record],
      invalid: reason ? [...acc.invalid, record] : acc.invalid,
      suppressedPositions: [...acc.suppressedPositions, ...suppress],
    }
  }, { valid: [], invalid: [], suppressedPositions: [] })
}

function byCapturedAtThenId(a, b) {
  const ca = a.captured_at ?? ''
  const cb = b.captured_at ?? ''
  if (ca !== cb) return ca < cb ? -1 : 1
  const ia = a.finding_id ?? ''
  const ib = b.finding_id ?? ''
  if (ia === ib) return 0
  return ia < ib ? -1 : 1
}

// Pure. Partitions a run's findings into what may still be promoted and what a stale
// correction has taken out of play, plus the audit trail for both. Returns a frozen
// structure; caller-owned finding objects are passed through untouched.
export function resolveStaleCorrections(findings) {
  const list = Array.isArray(findings) ? findings : []
  const { valid, invalid, suppressedPositions } = classifyCorrections(list, indexFindingIds(list))
  const suppressed = new Set(suppressedPositions)
  const suppressedFindingIds = [...new Set(
    [...suppressed]
      .sort((a, b) => a - b)
      .map((position) => list[position]?.finding_id)
      .filter((id) => id != null),
  )]
  return Object.freeze({
    candidates: Object.freeze(list.filter((_, index) => !suppressed.has(index))),
    suppressedFindingIds: Object.freeze(suppressedFindingIds),
    corrections: Object.freeze([...valid].sort(byCapturedAtThenId)),
    invalidCorrections: Object.freeze([...invalid].sort(byCapturedAtThenId)),
  })
}
