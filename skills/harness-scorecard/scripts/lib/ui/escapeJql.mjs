// The customer-escape population as a Jira filter (SPEC-unit-details §2.2; owner 2026-11-18: a JQL,
// not a key list). Pure. The features are the ones qa-test-plan or qa-test-run worked on; only
// well-formed keys and an ISO cutoff reach the query text.
const KEY = /^[A-Z][A-Z0-9_]*-\d+$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
// The created-on-or-after day every Jira read uses (readers/jira/index.mjs default).
export const ESCAPE_CUTOFF = '2026-10-01'

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const featureKeyOf = (r) => {
  if (r.lane === 'plan-scenario' && r.facts?.kind === 'plan') return r.facts.key
  if (r.lane === 'run-finding' && r.facts?.kind === 'run') return r.facts.planKey
  return null
}

// With feature rows read from Jira, only keys Jira returned: linkedIssues("<missing key>") makes Jira
// reject the whole query. Without any feature row (Jira not read yet), every tested key.
const knownToJira = (rows) => {
  const known = new Set(rows.filter((r) => r.lane === 'feature').map((r) => r.facts?.key))
  return known.size ? (k) => known.has(k) : () => true
}
export const testedFeatures = (rows) => [...new Set(rows.map(featureKeyOf).filter((k) => typeof k === 'string' && KEY.test(k)))]
  .filter(knownToJira(rows)).sort(byKey)

// → the JQL text, or null with no feature or a malformed cutoff.
export const escapeJql = (keys, cutoff = ESCAPE_CUTOFF) => {
  const safe = keys.filter((k) => KEY.test(k))
  if (!safe.length || !DAY.test(cutoff)) return null
  const links = safe.map((k) => `issue in linkedIssues("${k}")`).join(' OR ')
  return `issuetype = Defect AND created >= "${cutoff}" AND (parent in (${safe.join(', ')}) OR ${links}) ORDER BY created DESC`
}

export const ESCAPE_JQL_NOTE = 'Defects on the features qa-test-plan or qa-test-run worked on. Jira’s count may differ from the scorecard’s: the scorecard leaves out Duplicate and archived defects, and counts every defect it reads.'
