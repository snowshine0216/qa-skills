import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
export const RCA_STAGES = ['candidate-approved', 'draft-approved', 'posted', 'knowledge-collected']
const text = value => typeof value === 'string' && value.trim().length > 0
const usableRevision = event => Number.isSafeInteger(event.revision) && event.revision > 0
const nativeKey = event => canonicalJson([event.provider, event.nativeEventId])
const sameRef = (a, b) => text(a?.path) && /^[a-f0-9]{64}$/.test(a?.sha256 ?? '') && a.path === b?.path && a.sha256 === b?.sha256
function qualification(event, proofs, range) {
  if (!text(event.nativeEventId) || !usableRevision(event)) return 'NATIVE_EVENT_IDENTITY_MISSING'
  if (!RCA_STAGES.includes(event.stage)) return 'STAGE_UNRECOGNIZED'
  if (!/^\d+$/.test(event.issueId ?? '') || !text(event.provider) || !text(event.episodeId)) return 'ISSUE_LINKAGE_UNPROVEN'
  if (!proofs.some(proof => proof.nativeEventId === event.nativeEventId && proof.revision === event.revision && sameRef(proof.reference, event.proofRef))) return 'STAGE_PROOF_UNBOUND'
  const time = authoritativeInstant(event.eventTime)
  if (time == null) return 'EVENT_TIME_MISSING'
  if (time < Date.parse(range.start) || time >= Date.parse(range.end)) return 'OUTSIDE_EVENT_RANGE'
  return 'ELIGIBLE'
}
function nativeSelection(input, proofs, range) {
  const copies = [...input].sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
  if (copies.some(event => !text(event.provider) || !text(event.nativeEventId)))
    return { ...copies[0], qualification: qualification(copies[0], proofs, range),
      alternatives: copies.map(event => ({ ...event, qualification: qualification(event, proofs, range) })), copies }
  const known = copies.filter(usableRevision), unknown = copies.filter(event => !usableRevision(event))
  const revision = Math.max(...known.map(event => event.revision))
  const latest = known.filter(event => event.revision === revision)
  if (unknown.length) return { ...(latest[0] ?? unknown[0]), qualification: 'NATIVE_EVENT_IDENTITY_MISSING',
    alternatives: [...latest, ...unknown].map(event => ({ ...event, qualification: qualification(event, proofs, range) })), copies }
  const meanings = latest.map(({ observedAt, ...event }) => canonicalJson(event))
  const ambiguous = new Set(meanings).size > 1
  return { ...latest[0], ...(ambiguous ? { qualification: 'NATIVE_REVISION_AMBIGUOUS',
    alternatives: latest.map(event => ({ ...event, qualification: qualification(event, proofs, range) })) } : {}), copies }
}
// Inputs are independently evidenced native facts, never public item-snapshot stage flags.
export function joinRcaStages({ events, proofs, range }) {
  const keys = [...new Set(events.map(nativeKey))].sort()
  const selected = keys.map(key => nativeSelection(events.filter(event => nativeKey(event) === key), proofs, range))
  const qualified = selected.map(event => ({ ...event, qualification: event.qualification ?? qualification(event, proofs, range) }))
  return { unit: 'recorded stage events', eligible: qualified.filter(event => event.qualification === 'ELIGIBLE'),
    excluded: qualified.filter(event => event.qualification !== 'ELIGIBLE'), retained: qualified }
}
