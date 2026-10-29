const ratio = (numerator, denominator, empty = 1) => denominator ? numerator / denominator : empty
const round = (value) => Number(value.toFixed(6))

export function computeGoldenMetrics(obligations, scenarios) {
  const obligationIds = new Set((obligations || []).map(({ obligation_id: id }) => id))
  const criticalIds = new Set((obligations || []).filter(({ priority }) => ['P0', 'P1'].includes(priority)).map(({ obligation_id: id }) => id))
  const covered = new Set((scenarios || []).flatMap(({ obligation_ids: ids }) => ids || []).filter((id) => obligationIds.has(id)))
  const supported = (scenarios || []).filter(({ obligation_ids: ids }) => (ids || []).some((id) => obligationIds.has(id)))
  const traced = (scenarios || []).filter(({ evidence_refs: refs }) => (refs || []).length > 0)
  const texts = (scenarios || []).map(({ normalized_text: text }) => text).filter(Boolean)
  const duplicates = texts.length - new Set(texts).size
  const overall = ratio(covered.size, obligationIds.size)
  const precision = ratio(supported.length, (scenarios || []).length)
  return {
    p0_p1_recall: round(ratio([...criticalIds].filter((id) => covered.has(id)).length, criticalIds.size)),
    overall_recall: round(overall),
    precision: round(precision),
    f1: round(overall + precision ? (2 * overall * precision) / (overall + precision) : 0),
    unsupported_scenario_rate: round(1 - precision),
    duplicate_rate: round(ratio(duplicates, texts.length, 0)),
    evidence_traceability_rate: round(ratio(traced.length, (scenarios || []).length)),
  }
}
