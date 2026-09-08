const hasTrustworthyAvailableAt = (value) =>
  typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))

const isOnOrBeforeCutoff = (availableAt, cutoffAt) => {
  const available = Date.parse(availableAt)
  const cutoff = Date.parse(cutoffAt)
  return Number.isFinite(available) && Number.isFinite(cutoff) && available <= cutoff
}

const isPreReleasePredictor = (measure, cutoffAt) =>
  hasTrustworthyAvailableAt(measure?.availableAt)
  && isOnOrBeforeCutoff(measure.availableAt, cutoffAt)

export function filterPreReleasePredictors({ measures, cutoffAt } = {}) {
  return (measures ?? []).filter((measure) => isPreReleasePredictor(measure, cutoffAt))
}

const isOutcomeLabel = (record) =>
  record?.kind === 'outcome-label' || record?.role === 'outcome'

export function separateOutcomeLabels({ records, cutoffAt } = {}) {
  const list = records ?? []
  return {
    predictors: filterPreReleasePredictors({
      measures: list.filter((record) => record?.kind !== 'outcome-label'),
      cutoffAt,
    }),
    outcomeLabels: list.filter(isOutcomeLabel),
  }
}
