// Feature family (SPEC-feature-delivery §2): the feature, its children and their children. Pure.
// Children come from `parent in (…)` searches of at most 50 keys each (plan risk table).
import { chunk, KEY_RE } from '../jira/query.mjs'

export const CHILD_CHUNK = 50
export const FAMILY_FIELDS = Object.freeze(['issuetype', 'parent'])

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const uniqueKeys = (keys) => [...new Set(keys.filter((key) => typeof key === 'string' && KEY_RE.test(key)))].sort(byKey)

export const childJqls = (keys) =>
  chunk(uniqueKeys(keys), CHILD_CHUNK).map((part) => `parent in (${part.join(', ')}) ORDER BY key ASC`)

const parentOf = (issue) => issue?.fields?.parent?.key

// parent key → child keys, for issues with a usable key and parent key.
export const groupByParent = (issues) => {
  const usable = issues.filter((i) => KEY_RE.test(i?.key ?? '') && KEY_RE.test(parentOf(i) ?? ''))
  return new Map([...Map.groupBy(usable, parentOf)].map(([parent, children]) => [parent, children.map((c) => c.key)]))
}

export const childKeysOf = (keys, byParent) => uniqueKeys(keys.flatMap((key) => byParent.get(key) ?? []))

export const familyKeysOf = (featureKey, byParent) => {
  const children = childKeysOf([featureKey], byParent)
  return uniqueKeys([featureKey, ...children, ...childKeysOf(children, byParent)])
}
