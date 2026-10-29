import { normalizedOwnerRevisions } from './normalized.mjs'
import { readSourceEnvelopes } from '../calendar/source-envelopes.mjs'
import { projectRttEvidence } from './project.mjs'
import { projectVerificationEvidence } from '../../rtt/verification/project.mjs'
import { digest } from '../sync/contract.mjs'
import { verificationInstant } from '../../rtt/verification/event.mjs'

const outcome = value => ({ 'ai-verify-pass': 'pass', 'ai-fix-confirmation': 'pass',
  'ai-verify-failed': 'failed', 'ai-verify-blocked': 'blocked' })[value] ?? null
const gap = code => ({ code, action: 'Inspect original retained identity/time proof; do not infer it from a key or current configuration.' })
const knownSources = sources => sources.filter(source => source.envelope?.type === 'rtt-verification-evidence' &&
  source.envelope.rttEvidence)

function originalEvents(sources) {
  const entries=knownSources(sources).flatMap(source=>
    projectRttEvidence(source.envelope.rttEvidence).rttEvidence.observations.map(observation=>({source,observation})))
  if (!entries.length) return []
  return projectVerificationEvidence({observations:entries.map(entry=>entry.observation)}).events.map(event=>{
    const source=entries.find(entry=>entry.observation===event.original).source
    return {...event,recordId:event.eventId ?? `rtt:unproven:${digest(event.original)}`,
      proofRefs:[...event.proofRefs,{kind:'retained-original',sourceId:source.id,path:source.path,sha256:source.sha256}]}
  })
}
function legacyEvents(record) {
  const revisions = record.sourceRevisions ?? []
  const values = revisions.length ? revisions : [{ item: { id: record.id, key: record.key,
    eventTime: record.eventTime, observedAt: record.observedAt, outcome: record.rawValue ?? record.effectiveValue } }]
  return values.map(({ item, sourceId, sourceSha256 }) => {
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
  })
}
function correctionEvents(record, events) {
  const corrected = record.history?.at(-1)?.action === 'correct'
  if (!corrected) return events
  const currentItem = record.sourceRevisions.find(revision => revision.revision === record.selection.currentRevision)?.item
  return events.map(event => ({ ...event, effective: { ownerRecordId: record.id,
    outcome: outcome(record.effectiveValue), code: record.effectiveValue === currentItem?.outcome ? currentItem?.code : null,
    note: currentItem?.note ?? '' } }))
}
export function retainedRttEvents(records, sources) {
  const originals = originalEvents(sources)
  return records.filter(record => record.stream === 'rtt').flatMap(record => {
    const bound = originals.filter(event => event.recordId === record.id && event.proofRefs.some(ref =>
      ref.kind === 'retained-original' && record.sourceRevisions?.some(revision =>
        ref.sourceId === revision.sourceId && ref.path === revision.sourcePath && ref.sha256 === revision.sourceSha256)))
    return correctionEvents(record, bound.length ? [...bound, ...normalizedOwnerRevisions(record, bound, sources)] : legacyEvents(record))
  })
}
export function qualifyRetainedRecord(record, sources) {
  if (!record || record.stream !== 'rtt') return record
  const hasOriginal = knownSources(sources).some(source => record.sourceRevisions?.some(revision =>
    revision.sourceId === source.id && revision.sourceSha256 === source.sha256))
  if (!hasOriginal) return { ...record, rtt: { events: [], qualification: { state: 'qualified',
    code: 'LEGACY_VERIFICATION_PROOF_UNPROVEN',
    reason: 'Canonical Jira site, immutable event identity and original verification proof are not established for this legacy record.' } } }
  const events = retainedRttEvents([record], sources)
  const edited = events.some(event => event.gaps.some(item => item.code.includes('comment-edited')))
  const missingIdentity = events.some(event => !event.identity)
  const unbound = events.some(event => event.gaps.some(item => item.code === 'normalized-event-proof-unbound'))
  const eventTime = edited || unbound ? null : record.eventTime
  const eligibility = edited || missingIdentity || unbound ? { state: 'excluded',
    code: edited ? 'VERIFICATION_COMMENT_EDITED' : unbound ? 'VERIFICATION_PROOF_UNBOUND' : 'IMMUTABLE_SITE_IDENTITY_MISSING',
    reason: edited ? 'Retained original comment bodies changed; verification time is unproved.' : unbound ?
      'A normalized same-owner revision lacks original verification proof binding.' : 'Canonical Jira site and immutable issue identity are not proved by this retained source.' } : record.eligibility
  const included = eligibility.state === 'included'
  return { ...record, eventTime, eligibility,
    rtt: { gaps: events.flatMap(event => event.gaps), events },
    summary: { passed: included && outcome(record.effectiveValue) === 'pass' ? 1 : 0,
      failed: included && outcome(record.effectiveValue) === 'failed' ? 1 : 0,
      blocked: included && outcome(record.effectiveValue) === 'blocked' ? 1 : 0,
      timed: included ? 1 : 0, untimed: eventTime ? 0 : 1, excluded: included ? 0 : 1 } }
}

export function readQualifiedRttRecord(db, record) {
  const hasEnvelopes = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'retained_source_envelopes'").get()
  return qualifyRetainedRecord(record, hasEnvelopes ? readSourceEnvelopes(db) : [])
}
