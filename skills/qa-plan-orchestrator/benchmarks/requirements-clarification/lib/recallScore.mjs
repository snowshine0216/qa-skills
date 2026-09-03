import { itemCoversLabel } from './recallMatch.mjs'

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function coversAny(item, labels) {
  return (labels || []).some((label) => itemCoversLabel(item, label))
}

export function scoreTrial({
  askedItems = [],
  blockerLabels = [],
  clearControls = [],
  scored = true,
} = {}) {
  const asked = askedItems || []
  const truePositives = asked.filter((item) => coversAny(item, blockerLabels)).length
  const falsePositives = asked.filter((item) => !coversAny(item, blockerLabels)).length
  const covered = (blockerLabels || []).filter((label) => asked.some((item) => itemCoversLabel(item, label)))
  const recall = blockerLabels.length === 0 ? 1 : covered.length / blockerLabels.length
  const precision = asked.length === 0
    ? 1
    : truePositives === 0 ? 0 : truePositives / (truePositives + falsePositives)
  const clearControlHits = asked.filter((item) => coversAny(item, clearControls)).length
  return {
    recall,
    precision,
    truePositives,
    falsePositives,
    askedCount: asked.length,
    coveredIds: covered.map((label) => label.id),
    clearControlHits,
    scored,
  }
}

export function aggregateHoldout(trialScores) {
  const rows = trialScores || []
  return {
    recall: median(rows.map((row) => row.recall)),
    precision: median(rows.map((row) => row.precision)),
    missShapeRecall: rows.length === 0 ? 0 : Math.min(...rows.map((row) => row.missShapeRecall)),
  }
}

export function trainingGate(score = {}) {
  if (score.missingTrials) return { recallOk: false, precisionOk: false }
  return {
    recallOk: score.recall === 1,
    precisionOk: score.precision >= 0.85,
  }
}

export function missShapeRecall(askedItems, missShapeLabels) {
  if (!missShapeLabels?.length) return 1
  const covered = missShapeLabels.filter((label) => askedItems.some((item) => itemCoversLabel(item, label)))
  return covered.length / missShapeLabels.length
}
