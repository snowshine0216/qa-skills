import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
const refKey = source => `${source.path}:${source.sha256}`
function snapshots(records, sources) {
  return sources.filter(source => source.envelope?.rcaEvidence?.kind === 'candidate-snapshot').flatMap(source => {
    const evidence = source.envelope.rcaEvidence
    const revisions = records.flatMap(record => (record.sourceRevisions ?? []).filter(revision =>
      revision.sourceId === source.id && revision.sourcePath === source.path && revision.sourceSha256 === source.sha256).map(revision => revision.item))
    return [{ reference: { path: source.path, sha256: source.sha256 }, observedAt: source.envelope.updatedAt,
      acquisition: source.rcaAcquisition ?? null, fingerprint: evidence.queryFingerprint, selector: evidence.selector, window: evidence.window,
      coverage: evidence.coverage, items: revisions }, ...(evidence.priorSnapshots ?? []).map(snapshot => ({ ...snapshot, acquisition: source.rcaAcquisition ?? null }))]
  }).filter((source, index, all) => all.findIndex(other => refKey(other.reference) === refKey(source.reference)) === index)
}
const clock = snapshot => authoritativeInstant(snapshot.observedAt)
const members = snapshot => (snapshot?.items ?? []).filter(item => item.metadata?.currentMembership === true)
const positiveMembers = snapshot => members(snapshot).filter(item =>
  item.sourceRef === snapshot.reference.path && authoritativeInstant(item.observedAt) === clock(snapshot))
const history = snapshot => ({ reference: snapshot.reference, observedAt: snapshot.observedAt, coverage: snapshot.coverage })
function membershipMeaning(entry) {
  return canonicalJson([entry.coverage, entry.items.map(({ observedAt, sourceRef, metadata, ...item }) => {
    const { priorSourceRef, ...facts } = metadata
    return canonicalJson({ ...item, metadata: facts })
  }).sort()])
}
function positiveConflict(entries, complete) {
  const observations = entries.filter(entry => !complete || clock(entry) >= clock(complete)).flatMap(entry =>
    members(entry).filter(item => item.sourceRef === entry.reference.path).map(item => ({ item, entry })))
  if (observations.some(({ item, entry }) => authoritativeInstant(item.observedAt) == null ||
    authoritativeInstant(item.observedAt) !== clock(entry))) return true
  return observations.some(({ item }) => {
    const copies = observations.filter(other => other.item.id === item.id)
    const latest = Math.max(...copies.map(other => authoritativeInstant(other.item.observedAt)))
    const meanings = copies.filter(other => authoritativeInstant(other.item.observedAt) === latest)
      .map(other => membershipMeaning({ coverage: null, items: [other.item] }))
    return new Set(meanings).size > 1
  })
}
function scopeProjection(entries, now) {
  const ordered = [...entries].sort((a, b) => (clock(b) ?? -Infinity) - (clock(a) ?? -Infinity) ||
    refKey(a.reference).localeCompare(refKey(b.reference)))
  const latest = ordered[0]
  const competitors = ordered.filter(entry => clock(entry) === clock(latest))
  const candidateComplete = ordered.find(entry => entry.coverage.status === 'complete')
  const completePeers = candidateComplete ? ordered.filter(entry => entry.coverage.status === 'complete' && clock(entry) === clock(candidateComplete)) : []
  const ambiguous = ordered.some(entry => clock(entry) == null) || new Set(competitors.map(membershipMeaning)).size > 1 ||
    new Set(completePeers.map(membershipMeaning)).size > 1 || positiveConflict(ordered, candidateComplete)
  const complete = ambiguous ? null : candidateComplete
  const base = members(complete)
  const partials = ambiguous ? [] : ordered.filter(entry => entry.coverage.status !== 'complete' && (!complete || clock(entry) > clock(complete)))
  const positives = partials.flatMap(positiveMembers)
  const provisional = positives.filter((item, index, all) => !base.some(member => member.id === item.id) && all.findIndex(other => other.id === item.id) === index)
  const identities = [...base, ...provisional].map(member => positives.find(item => item.id === member.id) ?? member).map(item => ({ ...item,
    provisional: !base.some(member => member.id === item.id), aliases: [...new Set(entries.flatMap(entry => entry.items.filter(other => other.id === item.id).flatMap(other => [other.key, ...(other.metadata?.aliases ?? [])])))].sort() }))
  const age = complete && authoritativeInstant(now) != null ? Math.max(0, authoritativeInstant(now) - clock(complete)) : null
  return { acquisition: latest.acquisition, queryFingerprint: latest.fingerprint, selector: latest.selector, window: latest.window,
    status: ambiguous ? 'ambiguous' : latest.coverage.status, observedAt: latest.observedAt,
    current: history(latest), lastComplete: complete ? history(complete) : null, lastCompleteAgeMs: age,
    members: identities, provisionalIds: provisional.map(item => item.id),
    retainedMembers: entries.flatMap(entry => entry.items).filter((item, index, all) => all.findIndex(other => other.id === item.id) === index),
    history: ordered.map(history), reason: ambiguous ? 'Observation order is ambiguous; no current census is asserted.' :
      latest.coverage.status === 'complete' ? 'Current selector membership as of the source observation.' : 'Last known complete membership plus provisional observations; departures are unproved.' }
}
export function projectRcaMembership({ records, sources, now = null }) {
  const all = snapshots(records, sources)
  const scopeKey = snapshot => canonicalJson([snapshot.fingerprint, snapshot.acquisition?.fingerprint ?? 'unattributed-local-capture'])
  const fingerprints = [...new Set(all.map(scopeKey))].sort()
  return { unit: 'current selector members', scopes: fingerprints.map(fingerprint => scopeProjection(all.filter(snapshot => scopeKey(snapshot) === fingerprint), now)),
    qualification: 'Membership is independent of the event view span and never proves stage activity.' }
}
