import { normalizedOwnerRevisions } from './normalized.mjs'
import { bindLegacyCopy, provenJira } from './legacy-binding.mjs'
import { projectRttEvidence } from './project.mjs'
import { projectVerificationEvidence } from '../../rtt/verification/project.mjs'
import { digest } from '../sync/contract.mjs'
import { eventCopies, effectiveEvent } from '../../rtt/verification/selection.mjs'
import { qualifyCommentEdits } from '../../rtt/verification/comment-edits.mjs'
import { verificationInstant } from '../../rtt/verification/event.mjs'

import { verificationLabelOutcome as outcome, qualifyVerificationOutcome } from '../../rtt/verification/outcome.mjs'

const gap = code => ({ code, action: 'Inspect original retained identity/time proof; do not infer it from a key or current configuration.' })
const knownSources = sources => sources.filter(source => source.envelope?.type === 'rtt-verification-evidence' &&
  source.envelope.rttEvidence)

// The ID a pre-D5 (M1/D1) Sync minted for this same event: its label-add history entry, proved by this observation.
const priorRuleIds = event => event.trace?.kind === 'fix-comment' && event.trace.labelAdd && event.identity
  ? [`rtt:${event.identity.site}:${event.identity.issueId}:label-history:${event.trace.labelAdd.historyId}`] : []

function originalEvents(sources) {
  const entries=knownSources(sources).flatMap(source=>
    projectRttEvidence(source.envelope.rttEvidence).rttEvidence.observations.map(observation=>({source,observation})))
  if (!entries.length) return []
  return projectVerificationEvidence({observations:entries.map(entry=>entry.observation)}).events.map(event=>{
    const source=entries.find(entry=>entry.observation===event.original).source
    const mintedId=`rtt:unproven:${digest(event.original)}`
    return {...event,recordId:event.eventId ?? mintedId,mintedId,priorIds:priorRuleIds(event),
      proofRefs:[...event.proofRefs,{kind:'retained-original',sourceId:source.id,path:source.path,sha256:source.sha256}]}
  })
}
// A legacy revision that copies a Jira-proven event becomes that event (`legacy-binding.mjs`); any other stays as is.
// A revision read from a retained Jira RTT source is never a legacy copy: unowned, it stays unbound.
function legacyEvents(record, { proven, jiraIds }) {
  const bind = value => jiraIds.has(value.sourceId) ? null : bindLegacyCopy(value, proven, record.id)
  const revisions = record.sourceRevisions ?? []
  const values = revisions.length ? revisions : [{ item: { id: record.id, key: record.key,
    eventTime: record.eventTime, observedAt: record.observedAt, outcome: record.rawValue ?? record.effectiveValue } }]
  return values.map(value => bind(value) ?? unboundLegacyEvent(record, value))
}
function unboundLegacyEvent(record, { item, sourceId, sourceSha256 }) {
  const provider = item.metadata?.provider, issueId = item.metadata?.issueId
  const proved = typeof provider === 'string' && /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(provider) &&
    /^[1-9]\d*$/.test(String(issueId ?? ''))
  const identity = proved ? { site: provider, issueId: String(issueId), currentKey: item.key,
    aliases: [{ key: item.key, proofRefs: [{ sourceId, sha256: sourceSha256 }] }] } : null
  return { recordId: record.id, eventId: `retained:${record.id}`, identity, key: item.key,
    outcome: outcome(item.outcome), code: item.code ?? null, note: item.note ?? '',
    eventTime: item.eventTime ?? null, clock: { original: item.eventTime ?? null, precision: 'instant' },
    observedAt: item.observedAt ?? null, gaps: [...(proved ? [] : [gap('immutable-identity-unproven')]),
      ...(verificationInstant(item.eventTime) == null ? [gap('verification-event-time-missing')] : [])],
    acquisitionGaps: [], proofRefs: [{ sourceId, sha256: sourceSha256 }], original: item }
}
function correctionEvents(record, events) {
  const corrected = record.history?.at(-1)?.action === 'correct'
  if (!corrected) return events
  const currentItem = record.sourceRevisions.find(revision => revision.revision === record.selection.currentRevision)?.item
  return events.map(event => ({ ...event, effective: { ownerRecordId: record.id,
    outcome: outcome(record.effectiveValue), code: record.effectiveValue === currentItem?.outcome ? (currentItem?.code ?? null) : null,
    note: currentItem?.note ?? '' } }))
}
// A record minted as `rtt:unproven:<digest>` before its event was provable (e.g. a legacy pass read before D1), or as
// the M1 `label-history` ID before D5, stays owned by that exact hash-bound observation; it never binds to another.
const ownedBy = (event, record) => event.recordId === record.id || event.mintedId === record.id ||
  (event.priorIds ?? []).includes(record.id)
export function retainedRttEvents(records, sources) {
  const originals = originalEvents(sources)
  // Constant for this read: the Jira source IDs and the proven Jira events a legacy copy may bind to.
  const binding = { proven: originals.filter(provenJira), jiraIds: new Set(knownSources(sources).map(source => source.id)) }
  return records.filter(record => record.stream === 'rtt').flatMap(record => {
    const bound = originals.filter(event => ownedBy(event, record) && event.proofRefs.some(ref =>
      ref.kind === 'retained-original' && record.sourceRevisions?.some(revision =>
        ref.sourceId === revision.sourceId && ref.path === revision.sourcePath && ref.sha256 === revision.sourceSha256)))
      .map(event => ({ ...event, recordId: record.id }))
    return correctionEvents(record, bound.length ? [...bound, ...normalizedOwnerRevisions(record, bound, sources)] : legacyEvents(record, binding))
  })
}
function proofEligibility(gaps) {
  const failed = gaps.find(item => item.code !== 'current-key-ambiguous')
  if (!failed) return null
  const code = failed.code === 'verification-comment-edited' ? 'VERIFICATION_COMMENT_EDITED' :
    failed.code === 'normalized-event-proof-unbound' ? 'VERIFICATION_PROOF_UNBOUND' :
      failed.code.toUpperCase().replaceAll('-', '_')
  return { state: 'excluded', code,
    reason: `Retained verification proof is qualified (${failed.code}). ${failed.action ?? ''}`.trim() }
}

function qualifyLegacyRecord(record) {
  const item = record.sourceRevisions?.find(revision => revision.revision === record.selection.currentRevision)?.item
  const value = record.history?.at(-1)?.action === 'correct' ? record.effectiveValue : item?.outcome ?? item?.metadata?.label
  const outcomeFailure = proofEligibility(qualifyVerificationOutcome({ outcome: outcome(value), gaps: [] }).gaps)
  const excluded = outcomeFailure && record.eligibility.state === 'included'
  return { ...record, ...(excluded ? { eligibility: outcomeFailure,
    summary: { ...record.summary, passed: 0, failed: 0, blocked: 0, timed: 0, excluded: 1 } } : {}),
    rtt: { events: [], qualification: { state: 'qualified', code: 'LEGACY_VERIFICATION_PROOF_UNPROVEN',
      reason: 'Canonical Jira site, immutable event identity and original verification proof are not established for this legacy record.' } } }
}

export function qualifyRetainedRecord(record, sources) {
  if (!record || record.stream !== 'rtt') return record
  const hasOriginal = knownSources(sources).some(source => record.sourceRevisions?.some(revision =>
    revision.sourceId === source.id && revision.sourceSha256 === source.sha256))
  if (!hasOriginal) return qualifyLegacyRecord(record)
  const events = retainedRttEvents([record], sources)
  // Reuse family authority before any range/winner selection; raw partial proof remains inspectable.
  const resolved = eventCopies(qualifyCommentEdits(events).map(effectiveEvent)).map(qualifyVerificationOutcome)
  const gaps = resolved.flatMap(event => event.gaps)
  const proofFailure = proofEligibility(gaps.filter(gap => gap.code !== 'verification-outcome-unsupported'))
  const outcomeFailure = proofEligibility(gaps.filter(gap => gap.code === 'verification-outcome-unsupported'))
  const eventTime = proofFailure ? null : record.eventTime
  const eligibility = proofFailure ?? outcomeFailure ?? record.eligibility
  const effectiveOutcome = resolved[0]?.outcome
  const included = eligibility.state === 'included'
  return { ...record, eventTime, eligibility,
    rtt: { gaps, events },
    summary: { passed: included && effectiveOutcome === 'pass' ? 1 : 0,
      failed: included && effectiveOutcome === 'failed' ? 1 : 0,
      blocked: included && effectiveOutcome === 'blocked' ? 1 : 0,
      timed: included ? 1 : 0, untimed: eventTime ? 0 : 1, excluded: included ? 0 : 1 } }
}
