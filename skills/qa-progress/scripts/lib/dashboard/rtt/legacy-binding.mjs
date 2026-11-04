import { verificationInstant } from '../../rtt/verification/event.mjs'
import { issueAssociationProved } from '../../rtt/verification/relevance.mjs'
import { supportedVerificationOutcome, verificationLabelOutcome } from '../../rtt/verification/outcome.mjs'

// M1b: an older daily-report / collection / audit-supplement RTT item is a copy of the Jira-proven event for the same
// issue. It takes that event's ID, identity and clock; it never contributes a clock of its own.
const conflictGap = { code: 'legacy-copy-outcome-conflict',
  action: 'Retain both copies; resolve which outcome the issue was verified with before counting it.' }
const INVALID = Symbol('invalid-url')

export function legacyOutcome(item) {
  const value = item.outcome ?? item.metadata?.label
  return supportedVerificationOutcome(value) ? value : verificationLabelOutcome(value)
}

function hostOf(ref) {
  if (ref == null) return null
  try {
    const url = new URL(ref)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password ? url.hostname : INVALID
  } catch { return INVALID }
}

// A current-label Jira event with a proven identity and clock; historical episodes and untimed events never bind.
export const provenJira = event => !event.association && event.original?.issue != null && issueAssociationProved(event) &&
  verificationInstant(event.eventTime) != null && !event.gaps.some(gap => gap.code !== 'current-key-ambiguous')

function issueIdMatch(item, event) {
  const sites = [item.metadata?.provider, hostOf(item.sourceRef)].filter(site => site != null)
  return String(item.metadata.issueId) === event.identity.issueId && sites.length > 0 &&
    sites.every(site => site === event.identity.site)
}

function keyMatch(item, event) {
  const keys = [event.identity.currentKey, ...(event.identity.aliases ?? []).map(alias => alias.key)]
  const copied = verificationInstant(item.observedAt), observed = verificationInstant(event.original.observedAt)
  return keys.includes(item.key) && item.sourceRef === `https://${event.identity.site}/browse/${item.key}` &&
    copied != null && observed != null && copied <= observed
}

const matches = (item, event) => item.metadata?.issueId != null ? issueIdMatch(item, event) : keyMatch(item, event)
const sameClock = (item, event) => item.eventTime == null ||
  verificationInstant(item.eventTime) === verificationInstant(event.eventTime)

function jiraEventFor(item, events) {
  const candidates = events.filter(event => provenJira(event) && matches(item, event) && sameClock(item, event))
  return new Set(candidates.map(event => event.eventId)).size === 1 ? candidates[0] : null
}

// Pure: the legacy revision as a copy of its Jira event, or null when no single proven Jira event matches it.
export function bindLegacyCopy({ item, sourceId, sourceSha256 }, events, recordId) {
  const jira = jiraEventFor(item, events)
  if (!jira) return null
  const { mintedId, priorIds, ...event } = jira
  const outcome = legacyOutcome(item), agrees = outcome === jira.outcome
  return { ...event, recordId, physicalRecordIds: [], key: item.key, observedAt: item.observedAt ?? null,
    outcome: agrees ? jira.outcome : outcome, code: agrees ? jira.code : null, note: agrees ? jira.note : '',
    gaps: agrees ? jira.gaps : [...jira.gaps, conflictGap], acquisitionGaps: [], original: item,
    proofRefs: [{ kind: 'legacy-copy', sourceId: sourceId ?? null, sha256: sourceSha256 ?? null }, ...jira.proofRefs] }
}
