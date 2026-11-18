// Settle: mark escapes on defect rows (SPEC-stage-3 §1). Pure.
// A defect on a feature qa-test-run tested gets flat facts (corrections override facts.<name>):
// escapeState ('ai-found' | 'candidate' | 'confirmed'), escapeSettledState (the same value, which
// no correction overrides, so a later AI label can beat an old 'rejected' answer: metrics/escape.mjs
// effectiveEscapeState), escapeFeature (lowest key), escapeCustomer, escapeLabelInJira, and
// escapeConflict when a claim label meets ai-missed.
// Off a qa-test-run feature, a Duplicate, or no escape signal → the row is unchanged.
// 'ai-assisted' plays no part.
import { featureKeyOf, runsFromFindings } from './links.mjs'

const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const MISSED_LABEL = 'ai-missed'
const CUSTOMER_LABEL = 'ai-escaped'
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })

const runFeatureKeys = (rows, runs) => {
  const findings = rows.filter((r) => r.lane === 'run-finding' && r.facts.kind === 'finding')
  return new Set((runs ?? runsFromFindings(findings)).map((run) => featureKeyOf(run.feature)).filter(Boolean))
}

const escapeFeatureOf = (facts, tested) => {
  const keys = [...(facts.links ?? []), ...(facts.featureKeys ?? []), facts.parent].filter((k) => tested.has(k))
  return [...new Set(keys)].sort(byKey)[0] ?? null
}

const stateOf = ({ claimed, missed, newFeature, customer }) => {
  if (claimed) return newFeature ? 'ai-found' : null
  if (missed) return 'confirmed'
  return newFeature || customer ? 'candidate' : null
}

const escapeFactsOf = (facts, feature) => {
  const labels = facts.labels ?? []
  const claimed = labels.some((l) => CLAIM_LABELS.includes(l))
  const missed = labels.includes(MISSED_LABEL)
  const customer = labels.includes(CUSTOMER_LABEL) || facts.affectedCustomersSet === true
  const state = stateOf({ claimed, missed, newFeature: facts.regression === 'new-feature', customer })
  if (!state) return null
  const conflict = claimed && missed ? { escapeConflict: true } : {}
  return { escapeState: state, escapeSettledState: state, escapeFeature: feature, escapeCustomer: customer, escapeLabelInJira: missed, ...conflict }
}

const markDefect = (row, tested) => {
  if (row.facts.resolution === 'Duplicate') return row
  const feature = escapeFeatureOf(row.facts, tested)
  const escape = feature ? escapeFactsOf(row.facts, feature) : null
  return escape ? { ...row, facts: { ...row.facts, ...escape } } : row
}

// runs: [{ feature, run, date }] from the run reader (a run with no findings counts), or null
// for the runs seen in finding rows.
export const markEscapes = (rows, runs = null) => {
  const tested = runFeatureKeys(rows, runs)
  return rows.map((r) => (r.lane === 'defect' ? markDefect(r, tested) : r))
}
