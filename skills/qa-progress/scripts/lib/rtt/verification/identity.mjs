import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { verificationInstant } from './event.mjs'

const gap = code => ({ code, action: 'Supply source-bound immutable Jira identity/key chronology; preserve original records.' })
export const providerId = id => typeof id === 'string' && /^[1-9]\d*$/.test(id) ? id :
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? String(id) : null
const validSite = site => typeof site === 'string' && /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(site)
export const validIssueKey = key => typeof key === 'string' && /^[A-Z][A-Z0-9]*-\d+$/.test(key)
export const identityKey = identity => identity ? `${identity.site}:${identity.issueId}` : null

function baseIdentity(observation) {
  const issueId = providerId(observation.issue?.id), site = observation.site
  if (!issueId || !validSite(site) || !validIssueKey(observation.issue?.key)) return null
  if (observation.issue.self != null) {
    try {
      const self = new URL(observation.issue.self)
      if (self.protocol !== 'https:' || self.hostname !== site || self.port || self.username || self.password ||
        self.pathname !== `/rest/api/3/issue/${issueId}` || self.search || self.hash) return null
    } catch { return null }
  }
  return { site, issueId }
}

const proof = observation => ({ sourceId: observation.sourceId, sha256: digestValue(observation) })
function aliasesOf(observations) {
  const observed = observations.map(observation => ({ key: observation.issue.key, proofRefs: [proof(observation)] }))
  const historical = observations.flatMap(observation => (observation.history?.entries ?? []).flatMap(entry =>
    verificationInstant(entry.created) == null ? [] : (Array.isArray(entry.items) ? entry.items : []).filter(item => typeof item?.field === 'string' && item.field.toLowerCase() === 'key')
      .flatMap(item => [item.fromString, item.toString].filter(validIssueKey)
        .map(key => ({ key, proofRefs: [{ ...proof(observation), historyId: entry.id ?? null }] })))))
  return [...new Set([...observed, ...historical].map(alias => alias.key))].map(key => ({ key,
    proofRefs: [...observed, ...historical].filter(alias => alias.key === key).flatMap(alias => alias.proofRefs) }))
}

function currentKeyOf(observations) {
  const keys = [...new Set(observations.map(observation => observation.issue.key))]
  if (keys.length === 1) return keys[0]
  const timed = observations.map(observation => ({ key: observation.issue.key,
    at: verificationInstant(observation.observedAt, observation.observedPrecision) }))
  if (timed.some(item => item.at == null)) return null
  const latest = Math.max(...timed.map(item => item.at))
  const latestKeys = [...new Set(timed.filter(item => item.at === latest).map(item => item.key))]
  return latestKeys.length === 1 ? latestKeys[0] : null
}

export function reconcileIdentities(observations) {
  const identities = observations.map(baseIdentity)
  return observations.map((observation, index) => {
    const identity = identities[index]
    if (!identity) return { identity: null, gaps: [gap('immutable-identity-unproven')] }
    const same = observations.filter((_, other) => identityKey(identities[other]) === identityKey(identity))
    const collision = observations.some((other, n) => other.issue.key === observation.issue.key &&
      identities[n] && identityKey(identities[n]) !== identityKey(identity))
    const currentKey = currentKeyOf(same)
    return { identity: { ...identity, currentKey, aliases: aliasesOf(same) },
      gaps: [...(collision ? [gap('identity-key-collision')] : []), ...(currentKey ? [] : [gap('current-key-ambiguous')])] }
  })
}
