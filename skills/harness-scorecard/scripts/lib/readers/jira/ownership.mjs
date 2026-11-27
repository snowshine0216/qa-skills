// Issues a QA owner of the roster owns (cf[QA Owner] in (<roster>), else = currentUser()) → owned keys, owned
// features, the defects those features link to, and each owned issue's QA owner (account id and display name
// only, SPEC defect-verify-auto-mode B2; never an email or avatar). Pure.
import { KEY_RE } from './query.mjs'

const DEFECT_TYPES = new Set(['Defect', 'Bug'])
export const isDefectType = (typeName) => DEFECT_TYPES.has(typeName)

export const NO_OWNERSHIP = Object.freeze({ available: false, ownedKeys: new Set(), features: new Set(), featureLinks: new Map(), owners: new Map() })

const nonBlank = (v) => typeof v === 'string' && v.trim() !== ''

/** issue fields, the QA Owner field id → { accountId, displayName } or null. */
export const qaOwnerOf = (fields, qaOwnerId) => {
  const user = qaOwnerId ? fields?.[qaOwnerId] : null
  if (!user || !nonBlank(user.accountId)) return null
  return { accountId: user.accountId, displayName: nonBlank(user.displayName) ? user.displayName.trim() : null }
}

const typeOf = (issue) => issue?.fields?.issuetype?.name ?? null
const validIssues = (issues) => issues.filter((i) => typeof i?.key === 'string' && KEY_RE.test(i.key))

const linkedOf = (issue) =>
  (Array.isArray(issue.fields?.issuelinks) ? issue.fields.issuelinks : [])
    .map((link) => link?.inwardIssue ?? link?.outwardIssue)
    .filter((linked) => typeof linked?.key === 'string' && KEY_RE.test(linked.key))
    .map((linked) => ({ key: linked.key, type: linked.fields?.issuetype?.name ?? null }))

const ownersOf = (issues, qaOwnerId) => new Map(issues
  .map((i) => [i.key, qaOwnerOf(i.fields, qaOwnerId)]).filter(([, owner]) => owner))

export const buildOwnership = (issues, qaOwnerId = null) => {
  const owned = validIssues(issues)
  const features = owned.filter((i) => !isDefectType(typeOf(i)))
  return {
    available: true,
    ownedKeys: new Set(owned.map((i) => i.key)),
    features: new Set(features.map((i) => i.key)),
    featureLinks: new Map(features.map((i) => [i.key, linkedOf(i)])),
    owners: ownersOf(owned, qaOwnerId),
  }
}

/** featureKeys (sorted), ownership → the QA owner of the first owned feature that has one, else null. */
export const featureOwnerOf = (featureKeys, ownership) =>
  featureKeys.map((key) => ownership.owners?.get(key)).find(Boolean) ?? null

export const linkedDefectKeys = (ownership) =>
  [...new Set([...ownership.featureLinks.values()].flat().filter((l) => isDefectType(l.type)).map((l) => l.key))].sort()

// Owned features among the defect's own links/parent, plus owned features that link to it.
export const featureKeysOf = (stored, ownership) => {
  if (!ownership.available) return []
  const fromDefect = stored.links.filter((key) => ownership.features.has(key))
  const fromFeature = [...ownership.featureLinks].filter(([, links]) => links.some((l) => l.key === stored.key)).map(([key]) => key)
  return [...new Set([...fromDefect, ...fromFeature])].sort()
}
