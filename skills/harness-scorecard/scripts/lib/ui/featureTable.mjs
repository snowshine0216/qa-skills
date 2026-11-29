// New feature test → by feature (SPEC-by-function §6, SPEC-nft-authentic §4.7-4.8). Pure:
// ledger rows → one row per feature key on the new-feature lanes or named as an escape's feature,
// with its metrics, the escape columns and the Jira display columns from the `feature` lane, and where its
// plan, run and explore work stands with its last activity day (featureStage.mjs, SPEC-nft-feature-stage §1).
import { computeOne } from '../metrics/compute.mjs'
import { featuresOf } from '../metrics/dims.mjs'
import { countedEscape, escapeRows, isConfirmed } from '../metrics/escape.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { featureColumns } from './jiraColumns.mjs'
import { featureCost } from './featureCost.mjs'
import { featureStages } from './featureStage.mjs'

const FEATURE_LANES = new Set(['plan-scenario', 'run-finding', 'author-pr', 'explore-run', 'escape'])
export const FEATURE_METRICS = Object.freeze([
  'plan.coverage.recall', 'run.detection.precision', 'author.merged', 'author.contract-coverage', 'escape.recall', 'escape.rate',
  'cost.total:new-feature-test', 'time.active-total:new-feature-test',
])
const UNIT_METRICS = FEATURE_METRICS.slice(0, 6)

const byEscapeFeature = (key) => (row) => row.facts?.escapeFeature === key

// Escape recall restricted to the feature (escapeFeature), so the cells add up to escape.recall.
// leakedKeys names each leaked defect so the cell can open its evidence (SPEC-data-accuracy §4.7);
// counted is false for a Won't Fix one that recall leaves out.
const escapeColumns = (key, rows, options, metrics) => {
  const keep = rowPredicate(options.filter)
  const leakedRows = escapeRows(rows).filter((r) => keep(r) && isConfirmed(r) && byEscapeFeature(key)(r))
  const leakedKeys = leakedRows.map((r) => ({ key: r.id.slice('defect:'.length), counted: countedEscape(r) }))
    .sort((a, b) => a.key.localeCompare(b.key))
  return { aiFoundReal: metrics['escape.recall'].k ?? null, leaked: leakedRows.length, leakedKeys }
}

const metricOptions = (id, key, options) => {
  const extraPredicate = id === 'escape.recall' ? byEscapeFeature(key) : (r) => featuresOf(r).includes(key)
  return { ...options, extraPredicate }
}

// A rebuilt freeze (SPEC-nft-authentic §4.2) is marked on the plan recall cell.
const provenanceOf = (key, rows) =>
  rows.find((r) => r.lane === 'plan-scenario' && r.facts?.kind === 'plan' && r.facts.freezeProvenance && featuresOf(r).includes(key))?.facts.freezeProvenance ?? null

const NO_STAGE = Object.freeze({ stage: { plan: null, run: null, explore: null }, lastActivity: null })

const featureRow = (key, rows, options, featureRows, stages) => {
  const metrics = Object.fromEntries(FEATURE_METRICS.map((id) => [id, computeOne(id, rows, metricOptions(id, key, options))]))
  const inFeature = (r) => featuresOf(r).includes(key)
  const models = [...new Set(rows.filter((r) => FEATURE_LANES.has(r.lane) && inFeature(r) && r.model).map((r) => r.model))].sort()
  const units = UNIT_METRICS.reduce((sum, id) => sum + (metrics[id].unitCount ?? 0), 0)
  return {
    key, ...featureColumns(key, featureRows.get(key)), metrics, models, units,
    ...escapeColumns(key, rows, options, metrics), freezeProvenance: provenanceOf(key, rows), cost: featureCost(rows, key, options),
    ...(stages.get(key) ?? NO_STAGE),
  }
}

const keysOf = (rows, keep) => {
  const laneKeys = rows.filter((r) => FEATURE_LANES.has(r.lane) && keep(r)).flatMap(featuresOf)
  const escapeKeys = escapeRows(rows).filter(keep).map((r) => r.facts.escapeFeature)
  return [...new Set([...laneKeys, ...escapeKeys])]
}

// Latest activity first (SPEC-nft-feature-stage D4), so work still in review is not buried; then units, then key.
const byActivity = (a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? '') || b.units - a.units || a.key.localeCompare(b.key)

export const featureTable = (rows, options) => {
  const featureRows = new Map(rows.filter((r) => r.lane === 'feature' && r.facts?.key).map((r) => [r.facts.key, r]))
  const stages = featureStages(rows.filter(rowPredicate(options.filter)))
  return keysOf(rows, rowPredicate(options.filter))
    .map((key) => featureRow(key, rows, options, featureRows, stages))
    .sort(byActivity)
}

// The All features row (SPEC-unit-details §2.8): each task-metric record once, equal to the function's Spend.
export const allFeaturesRow = (rows, options) => ({ cost: featureCost(rows, null, options) })
