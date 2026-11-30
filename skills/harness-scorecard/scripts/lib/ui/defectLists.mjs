// Defect lists on the function tabs (SPEC-by-function §2, §6). Pure.
// - verifiedDefects: Defect verify, one row per AI-verified defect in the span;
// - untaggedDefects: Automation review, AI-claimed defects still unlinked after the TC join
//   (the owner's to-do: name the TC in the ticket and the next collect links it);
// - aiDefects: AI-discovered defects by the Jira Regression field (owner 2026-11-17): Yes on
//   Automation review, Found by new feature testing on New feature test.
import { rowPredicate } from '../metrics/filters.mjs'
import { isAiDiscovered } from './functionCounts.mjs'
import { defectColumns } from './jiraColumns.mjs'

const VERIFY_WINDOW_DAYS = 30
const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const day = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null)
const ageDays = (from, asOf) => (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
const keyOf = (row, lane) => row.id.slice(lane.length + 1)
const newestFirst = (field) => (a, b) => (b[field] ?? '').localeCompare(a[field] ?? '') || a.key.localeCompare(b.key)

// A pass's Jira settle from the defect's stored status (SPEC defect-verify-verdicts V1.4): still Ready For
// Validation = awaiting-owner (auto-close off); a known status category other than done = owner-rejected; a done
// status, or a row stored without a status category, keeps the 30-day rules.
const RFV = 'Ready For Validation'
const ownerSettleOf = (defectFacts) => {
  if (defectFacts?.status === RFV) return 'awaiting-owner'
  const category = defectFacts?.statusCategory ?? null
  return category !== null && category !== 'done' ? 'owner-rejected' : null
}

// held / reopened / window-open (or an owner settle) for a pass; still-reproduces for a fail; not-testable for
// a not-testable label; fell-back for a block (spec §6, SPEC-verify-labels).
const outcomeOf = (facts, verified, asOf, defectFacts) => {
  if (facts.label === 'fail') return 'still-reproduces'
  if (facts.label === 'not-testable') return 'not-testable'
  if (facts.label !== 'pass') return 'fell-back'
  const owner = ownerSettleOf(defectFacts)
  if (owner) return owner
  if (facts.reopened) return 'reopened'
  return verified && ageDays(verified, asOf) >= VERIFY_WINDOW_DAYS ? 'held' : 'window-open'
}

export const verifiedDefects = (rows, { filter, asOf }) => {
  const keep = rowPredicate(filter)
  const defects = new Map(rows.filter((r) => r.lane === 'defect').map((d) => [keyOf(d, 'defect'), d]))
  return rows.filter((r) => r.lane === 'verify' && r.facts.label && keep(r)).map((r) => {
    // Only a changelog label date is shown as the verify date; a stand-in shows as unknown.
    const verified = r.facts.labelDateBasis === 'changelog' ? day(r.facts.labelAt) : null
    const defect = defects.get(keyOf(r, 'verify'))
    return {
      ...defectColumns(defect), project: defect?.project ?? r.project ?? null, status: defect?.facts.status ?? null,
      key: keyOf(r, 'verify'), resolved: day(defect?.facts.resolutiondate) ?? null, verified, result: r.facts.label,
      labelName: r.facts.labelName ?? null, outcome: outcomeOf(r.facts, verified ?? r.date, asOf, defect?.facts), featureKeys: r.facts.featureKeys ?? [],
    }
  }).sort(newestFirst('verified'))
}

const isAiClaim = (row) => (row.facts.labels ?? []).some((label) => CLAIM_LABELS.includes(label))

// Linked to a TC or run: a pipeline TC join, a run join or a TC named in the ticket. The Regression
// field alone places a defect on a function but names no TC, so a Yes defect stays on the to-do;
// a new-feature defect needs no pipeline TC. Rows settled before workflowBasis read the workflow.
const TC_LINKED = new Set(['pipeline-tc', 'run', 'ticket-tc'])
const needsTc = (facts) => {
  if (facts.regression === 'new-feature') return false
  return facts.workflowBasis === undefined ? facts.workflow === 'other' : !TC_LINKED.has(facts.workflowBasis)
}

export const untaggedDefects = (rows, { filter }) => {
  const keep = rowPredicate(filter)
  return rows.filter((r) => r.lane === 'defect' && isAiClaim(r) && needsTc(r.facts) && keep(r))
    .map((r) => ({
      key: keyOf(r, 'defect'), created: day(r.facts.created) ?? r.date, status: r.facts.status ?? null, resolution: r.facts.resolution ?? null,
      regression: r.facts.regression ?? null, tcNotFound: r.facts.tcIds ?? [], featureKeys: r.facts.featureKeys ?? [], ...defectColumns(r),
    }))
    .sort(newestFirst('created'))
}

const aiRow = (r) => ({
  key: keyOf(r, 'defect'), created: day(r.facts.created) ?? r.date, status: r.facts.status ?? null, resolution: r.facts.resolution ?? null,
  linkedBy: r.facts.workflowBasis ?? null, tcIds: r.facts.tcIds ?? [], featureKeys: r.facts.featureKeys ?? [], ...defectColumns(r),
})
const REGRESSION_VALUES = ['yes', 'new-feature', 'no', 'other']
const regressionBucket = (value) => (REGRESSION_VALUES.includes(value) ? value : 'unset')
const zeroCounts = () => Object.fromEntries([...REGRESSION_VALUES, 'unset'].map((k) => [k, 0]))

export const aiDefects = (rows, { filter }) => {
  const defects = rows.filter((r) => r.lane === 'defect' && rowPredicate(filter)(r))
  const listOf = (regression) => defects.filter((r) => isAiDiscovered(r, regression)).map(aiRow).sort(newestFirst('created'))
  const byRegression = defects.filter(isAiClaim).reduce((acc, r) => ({ ...acc, [regressionBucket(r.facts.regression)]: acc[regressionBucket(r.facts.regression)] + 1 }), zeroCounts())
  return { regression: listOf('yes'), newFeature: listOf('new-feature'), byRegression }
}
