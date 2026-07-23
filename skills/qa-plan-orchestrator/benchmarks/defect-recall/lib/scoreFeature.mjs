// Pure per-trial scoring and cross-trial aggregation for one benchmark feature.
// Aggregation rules follow the plan's benchmark contract: known metrics take the MIN
// across trials/assertion sets (all trials must cover known High risks), predictive
// metrics take the MEDIAN across trials (never the best trial), and directDefectIds
// is the intersection of the trials' direct sets.
import { normalizeText, defectCoverage, missingConcepts } from './conceptMatch.mjs'

const isHigh = (defect) => defect.priority === 'High'
const isKnown = (defect) => defect.classification === 'known_at_cutoff'
const isPredictive = (defect) => defect.classification === 'predictive_after_cutoff'

function recall(defects, coveredIds) {
  if (defects.length === 0) return 1
  return defects.filter((d) => coveredIds.has(d.defect_key)).length / defects.length
}

// Pure: one trial's plan scenarios scored against one assertion set.
export function scoreTrialSet({ scenarios, defects, assertionSet }) {
  const executable = scenarios.filter((s) => s.executable)
  const rows = defects.map((defect) => {
    const concepts = assertionSet[defect.defect_key] ?? {}
    const { covered, by } = defectCoverage(executable, concepts)
    return { defect, covered, by, concepts }
  })
  const coveredIds = new Set(rows.filter((r) => r.covered).map((r) => r.defect.defect_key))
  const highShapes = defects.some((d) => d.high_shape)
    ? defects.filter((d) => d.high_shape)
    : defects.filter((d) => isPredictive(d) && isHigh(d))
  return {
    directDefectIds: defects.filter((d) => coveredIds.has(d.defect_key)).map((d) => d.defect_key),
    knownHighRiskRecall: recall(defects.filter((d) => isKnown(d) && isHigh(d)), coveredIds),
    knownRecall: recall(defects.filter(isKnown), coveredIds),
    predictiveHighShapeRecall: recall(highShapes, coveredIds),
    predictiveRecall: recall(defects.filter(isPredictive), coveredIds),
    misses: rows.filter((r) => !r.covered).map(({ defect, concepts }) => ({
      defect_key: defect.defect_key,
      priority: defect.priority,
      classification: defect.classification,
      missing_concepts: scenarios.length === 0
        ? Object.keys(concepts)
        : missingConcepts(bestPartial(executable, concepts), concepts).map(({ category, index }) => `${category}[${index}]`),
    })),
  }
}

// Pure: the search text of the scenario missing the FEWEST concepts, for diagnostics.
function bestPartial(scenarios, concepts) {
  if (scenarios.length === 0) return ''
  const ranked = scenarios
    .map((s) => ({ text: s.searchText, missing: missingConcepts(s.searchText, concepts).length }))
    .sort((a, b) => a.missing - b.missing)
  return ranked[0].text
}

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const minOf = (values) => (values.length === 0 ? 0 : Math.min(...values))

// Pure: fold per-trial metric rows into the feature-level aggregate.
export function aggregateTrials(trialResults) {
  if (trialResults.length === 0) {
    return {
      directDefectIds: [],
      knownHighRiskRecall: 0,
      knownRecall: 0,
      predictiveHighShapeRecall: 0,
      predictiveRecall: 0,
    }
  }
  const intersection = trialResults
    .map((t) => new Set(t.directDefectIds))
    .reduce((acc, ids) => acc.filter((id) => ids.has(id)), [...trialResults[0].directDefectIds])
  return {
    directDefectIds: intersection,
    knownHighRiskRecall: minOf(trialResults.map((t) => t.knownHighRiskRecall)),
    knownRecall: minOf(trialResults.map((t) => t.knownRecall)),
    predictiveHighShapeRecall: minOf(trialResults.map((t) => t.predictiveHighShapeRecall)),
    predictiveRecall: median(trialResults.map((t) => t.predictiveRecall)),
  }
}

// Pure: probe the FULL plan text for exclusion claims a real defect contradicts.
export function detectContradictions(normPlanText, probes) {
  return (probes ?? [])
    .filter((probe) => (probe.exclusion_patterns ?? []).some((pattern) => normPlanText.includes(normalizeText(pattern).trim())))
    .map((probe) => ({ id: probe.id, defect_key: probe.defect_key, evidence: probe.evidence }))
}

// Pure: P0/P1 scenarios routed through fixtures frozen execution evidence proved infeasible.
export function detectInfeasibleHighRiskRoutes(scenarios, infeasibleFixtures) {
  return scenarios
    .filter((s) => s.executable && /^P[01]$/.test(s.priority))
    .flatMap((s) => (infeasibleFixtures ?? [])
      .filter((fixture) => {
        const normFixture = normalizeText(fixture).trim()
        return normFixture !== '' && normalizeText(s.searchText).includes(` ${normFixture} `)
      })
      .map((fixture) => ({ scenario: s.title, fixture })))
}

// Pure: risk kinds named by executable scenarios that no direct source evidence supports.
export function detectUnsupportedRiskKinds(scenarios, probes) {
  const executable = scenarios.filter((s) => s.executable)
  return (probes ?? [])
    .filter((probe) => executable.some((s) =>
      (probe.patterns ?? []).some((group) => group.some((alias) =>
        normalizeText(s.searchText).includes(` ${normalizeText(alias).trim()} `)))))
    .map((probe) => probe.kind)
}
