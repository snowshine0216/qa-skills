import { prMeaning, preferPrAnswer } from './records/pr-selection.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { reviewInstant } from './source.mjs'
import { providerIdentityValue } from './record-identity.mjs'
import { rawVerificationValue, verificationIdentity } from './records/domain.mjs'

const provenanceFields = new Set(['observedAt', 'sourceRef', 'sourceId', 'sourceSha256', 'sourcePath',
  'intakeSourceId', 'labelObservations', 'revisions', 'aliases', 'revisionStatus', 'identityStatus'])
const semantic = item => prMeaning(item) ?? canonicalJson(Object.fromEntries(Object.entries(item)
  .filter(([name]) => !provenanceFields.has(name))))
const itemOf = row => JSON.parse(row.item_json)
const clockOf = item => reviewInstant(item.observedAt) ? Date.parse(item.observedAt) : null
const common = (revisions, read) => {
  const values = revisions.map(read)
  return values.every(value => canonicalJson(value) === canonicalJson(values[0])) ? values[0] : null
}
function candidate(revision) {
  return { revision: revision.row.source_revision, sourceId: revision.row.source_id,
    sourcePath: revision.row.source_path, sourceSha256: revision.row.source_sha256,
    sourceRef: revision.item.sourceRef ?? null, observedAt: revision.item.observedAt ?? null,
    rawValue: rawVerificationValue(revision.item), eventTime: revision.item.eventTime ?? null }
}
function ambiguousIdentity(revisions) {
  if (['job-outcome', 'pull-request'].includes(revisions[0].item.kind)) return verificationIdentity(revisions[0].item)
  const ids = revisions.map(revision => providerIdentityValue(revision.item.metadata?.issueId))
  const known = [...new Set(ids.filter(value => value != null))]
  if (known.length === 1 && ids.every(value => value != null)) return { state: 'resolved',
    recordId: revisions[0].item.id, providerId: known[0], reason: 'Immutable provider ID recorded.' }
  if (!known.length) return verificationIdentity(revisions[0].item)
  return { state: 'ambiguous', recordId: revisions[0].item.id, providerId: null,
    reason: 'Immutable provider identity differs across retained source candidates.' }
}
function ambiguous(revisions, reason) {
  return { state: 'ambiguous', resolved: false, reason, currentRevision: null, evidence: null,
    candidates: revisions.map(candidate), rawValue: common(revisions, revision => rawVerificationValue(revision.item)),
    eventTime: common(revisions, revision => revision.item.eventTime ?? null),
    observedAt: common(revisions, revision => revision.item.observedAt ?? null),
    key: common(revisions, revision => revision.item.key), stream: common(revisions, revision => revision.item.stream),
    kind: common(revisions, revision => revision.item.kind), identity: ambiguousIdentity(revisions) }
}
function resolved(revision, candidates, state, reason) {
  return { state, resolved: true, reason, currentRevision: revision.row.source_revision,
    candidates: candidates.map(candidate), rawValue: rawVerificationValue(revision.item),
    eventTime: revision.item.eventTime ?? null, observedAt: revision.item.observedAt ?? null,
    key: revision.item.key, stream: revision.item.stream, kind: revision.item.kind,
    identity: verificationIdentity(revision.item), evidence: { sourceId: revision.row.source_id,
      sourcePath: revision.row.source_path, sourceSha256: revision.row.source_sha256,
      sourceRef: revision.item.sourceRef ?? null } }
}
export function selectRetainedSource(sourceRows, preference = preferPrAnswer) {
  const revisions = sourceRows.map(row => ({ row, item: itemOf(row) }))
  if (revisions.length === 1) {
    const clock = clockOf(revisions[0].item)
    return resolved(revisions[0], revisions, 'single', clock == null ?
      'Single retained observation; observation clock is unavailable.' : 'Single retained observation.')
  }
  if (revisions.some(revision => clockOf(revision.item) == null)) {
    return ambiguous(revisions, 'Observation order is ambiguous because a competing item clock is unavailable.')
  }
  const latestClock = Math.max(...revisions.map(revision => clockOf(revision.item)))
  const latest = preference(revisions.filter(revision => clockOf(revision.item) === latestClock))
  if (latest.length === 1) return resolved(latest[0], latest, 'latest', 'Latest authoritative item observation selected.')
  if (new Set(latest.map(revision => semantic(revision.item))).size !== 1) {
    return ambiguous(latest, 'Equal latest observation times contain conflicting source facts.')
  }
  const representative = [...latest].sort((a, b) => a.row.source_id.localeCompare(b.row.source_id))[0]
  return resolved(representative, latest, 'equivalent-latest',
    'Equal latest observation times contain equivalent facts; all source candidates are retained.')
}
