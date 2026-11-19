// The customer-escape population as a Jira filter (SPEC-unit-details §2.2; owner 2026-11-18: a JQL,
// not a key list). Pure. The features are the ones qa-test-plan or qa-test-run worked on; only
// well-formed keys and an ISO cutoff reach the query text.
import { testedFeatures as testedOf } from '../metrics/escapeRate.mjs'

const KEY = /^[A-Z][A-Z0-9_]*-\d+$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
// The created-on-or-after day every Jira read uses (readers/jira/index.mjs default).
export const ESCAPE_CUTOFF = '2026-10-01'


// With feature rows read from Jira, only keys Jira returned: linkedIssues("<missing key>") makes Jira
// reject the whole query. Without any feature row (Jira not read yet), every tested key.
const knownToJira = (rows) => {
  const known = new Set(rows.filter((r) => r.lane === 'feature').map((r) => r.facts?.key))
  return known.size ? (k) => known.has(k) : () => true
}
// The tested features (the rate's own population, metrics/escapeRate.mjs) that Jira knows.
export const testedFeatures = (rows) => testedOf(rows).filter(knownToJira(rows))

// → the JQL text, or null with no feature or a malformed cutoff.
export const escapeJql = (keys, cutoff = ESCAPE_CUTOFF) => {
  const safe = keys.filter((k) => KEY.test(k))
  if (!safe.length || !DAY.test(cutoff)) return null
  const links = safe.map((k) => `issue in linkedIssues("${k}")`).join(' OR ')
  return `issuetype = Defect AND created >= "${cutoff}" AND (parent in (${safe.join(', ')}) OR ${links}) ORDER BY created DESC`
}

export const ESCAPE_JQL_NOTE = 'Defects parented by or linked to the features qa-test-plan or qa-test-run worked on, the same population the rate counts. Jira’s count may differ: a link added after the last collect, or an archived defect the scorecard still holds.'
