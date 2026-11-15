// Issues where you are QA Owner (cf[QA Owner] = currentUser()) → owned keys, owned features and
// the defects those features link to. Pure. Only keys are kept, never names.
import { KEY_RE } from './query.mjs'

const DEFECT_TYPES = new Set(['Defect', 'Bug'])
export const isDefectType = (typeName) => DEFECT_TYPES.has(typeName)

export const NO_OWNERSHIP = Object.freeze({ available: false, ownedKeys: new Set(), features: new Set(), featureLinks: new Map() })

const typeOf = (issue) => issue?.fields?.issuetype?.name ?? null
const validIssues = (issues) => issues.filter((i) => typeof i?.key === 'string' && KEY_RE.test(i.key))

const linkedOf = (issue) =>
  (Array.isArray(issue.fields?.issuelinks) ? issue.fields.issuelinks : [])
    .map((link) => link?.inwardIssue ?? link?.outwardIssue)
    .filter((linked) => typeof linked?.key === 'string' && KEY_RE.test(linked.key))
    .map((linked) => ({ key: linked.key, type: linked.fields?.issuetype?.name ?? null }))

export const buildOwnership = (issues) => {
  const owned = validIssues(issues)
  const features = owned.filter((i) => !isDefectType(typeOf(i)))
  return {
    available: true,
    ownedKeys: new Set(owned.map((i) => i.key)),
    features: new Set(features.map((i) => i.key)),
    featureLinks: new Map(features.map((i) => [i.key, linkedOf(i)])),
  }
}

export const linkedDefectKeys = (ownership) =>
  [...new Set([...ownership.featureLinks.values()].flat().filter((l) => isDefectType(l.type)).map((l) => l.key))].sort()

// Owned features among the defect's own links/parent, plus owned features that link to it.
export const featureKeysOf = (stored, ownership) => {
  if (!ownership.available) return []
  const fromDefect = stored.links.filter((key) => ownership.features.has(key))
  const fromFeature = [...ownership.featureLinks].filter(([, links]) => links.some((l) => l.key === stored.key)).map(([key]) => key)
  return [...new Set([...fromDefect, ...fromFeature])].sort()
}
