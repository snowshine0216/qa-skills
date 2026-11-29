// Headline counts per function (owner 2026-11-17): plain volumes shown on the Overview cards and at
// the top of each tab, beside the rates. Pure. Every count follows the page's span and filters.
import { NO_FEATURE, featuresOf, pipelineOf } from '../metrics/dims.mjs'
import { escapeRows, isConfirmed, stepOf } from '../metrics/escape.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { AREVIEW_ORIGIN, isOrigin } from '../ledger/origin.mjs'
import { fixCounts } from './fixEpisodes.mjs'

const AI_DISCOVERED = 'ai-discovered'
const lane = (rows, name) => rows.filter((r) => r.lane === name)
const distinct = (values) => [...new Set(values)]
const featureKeys = (rows) => distinct(rows.flatMap(featuresOf)).filter((k) => k !== NO_FEATURE).sort()

// An AI-discovered defect whose Jira Regression field has this value ('yes' | 'new-feature').
export const isAiDiscovered = (row, regression) =>
  row.lane === 'defect' && (row.facts.labels ?? []).includes(AI_DISCOVERED) && row.facts.regression === regression

// automation-review's pipeline TCs: the retired Grok bots' rows never count (SPEC-verify-areview-cost §4.2).
const areviewTcs = (rows) => lane(rows, 'pipeline-tc').filter(isOrigin(AREVIEW_ORIGIN))

// Jobs reviewed = distinct Jenkins jobs in the daily summaries; the sub-line keeps the pipeline runs
// (date × family) and the failed TCs (SPEC areview-tab-disclosure D1).
const jobsReviewed = (rows) => {
  const summary = areviewTcs(rows).filter((r) => r.facts.inSummary !== false)
  return {
    id: 'jobs-reviewed', value: distinct(summary.map((r) => r.job ?? 'unknown-job')).length,
    parts: { pipelineRuns: distinct(summary.map((r) => `${r.date}|${pipelineOf(r)}`)).length, failedTcs: summary.length },
  }
}

// Hand repros done, by TC: distinct TCs with a hand verdict; the sub-line counts the hand checks.
const handRepros = (rows) => {
  const checked = areviewTcs(rows).filter((r) => r.facts.hand != null)
  return { id: 'hand-repros', value: distinct(checked.map((r) => r.facts.tc ?? r.id)).length, parts: { checks: checked.length } }
}

const automationReview = (rows) => [
  { id: 'regression-defects', value: rows.filter((r) => isAiDiscovered(r, 'yes')).length },
  jobsReviewed(rows),
  handRepros(rows),
]

const defectVerify = (rows) => [
  { id: 'verified-pass', value: lane(rows, 'verify').filter((r) => r.facts.label === 'pass').length },
  { id: 'verified-fail', value: lane(rows, 'verify').filter((r) => r.facts.label === 'fail').length },
  { id: 'verified-block', value: lane(rows, 'verify').filter((r) => r.facts.label === 'block').length },
]

const keyCount = (id, rows) => {
  const keys = featureKeys(rows)
  return { id, value: keys.length, keys }
}

// New-feature defects leaked (SPEC-nft-authentic §4.7): confirmed escapes, by the step they slipped
// through; 'other' is every step but plan and run (misclassified, filing, out of reach, not given).
const leaked = (rows) => {
  const steps = escapeRows(rows).filter(isConfirmed).map(stepOf)
  const plan = steps.filter((s) => s === 'plan').length
  const run = steps.filter((s) => s === 'run').length
  return { id: 'new-feature-leaked', value: steps.length, parts: { plan, run, other: steps.length - plan - run } }
}

const newFeatureTest = (rows) => [
  keyCount('features-plan-approved', lane(rows, 'plan-scenario').filter((r) => r.facts.kind === 'plan' && r.facts.status === 'approved')),
  keyCount('features-tested', lane(rows, 'run-finding').filter((r) => r.facts.kind === 'run')),
  { id: 'new-feature-defects', value: rows.filter((r) => isAiDiscovered(r, 'new-feature')).length },
  leaked(rows),
]

// Formal verification (SPEC-scorecard-formal-tab §5): plans with a model, PBT runs, open base backlog rows.
const formalKind = (rows, kind) => lane(rows, 'formal').filter((r) => r.facts.kind === kind)
const formalVerification = (rows) => [
  { id: 'formal-plans', value: formalKind(rows, 'plan').filter((r) => r.facts.hasModel).length },
  { id: 'pbt-runs', value: formalKind(rows, 'pbt-run').length },
  { id: 'backlog-open', value: formalKind(rows, 'backlog-item').filter((r) => r.facts.status === 'open').length },
]

const BY_FUNCTION = Object.freeze({ 'automation-review': automationReview, 'automation-fix': fixCounts, 'defect-verify': defectVerify, 'new-feature-test': newFeatureTest, 'formal-verification': formalVerification })

export const functionCounts = (fnId, rows, { filter }) => BY_FUNCTION[fnId]?.(rows.filter(rowPredicate(filter))) ?? []
