// Pure retrieval-metric formulas (spec §9, plan Task 18b). No I/O, no
// mutation, no shared state. `retrievedIds` is the deterministic ranker's
// output order (already carrying its own page-ID final tie-break); `null`
// return values signal "not applicable to this case" so callers can exclude
// them from a macro average rather than silently scoring them as zero.

// Recall@5(case) = grade2_in_top5 / total_grade2 (spec §9). Undefined for a
// case with zero grade-2 judgments -- callers restrict the macro average to
// positive cases, which always have >= 1 grade-2 row by construction.
export function recallAt5({ retrievedIds, judgmentMap }) {
  const totalGrade2 = [...judgmentMap.values()].filter((j) => j === 2).length
  if (totalGrade2 === 0) return null
  const grade2InTop5 = retrievedIds.filter((id) => judgmentMap.get(id) === 2).length
  return grade2InTop5 / totalGrade2
}

// Precision@5(case) = grade2_returned / number_returned, where
// number_returned is 1..5 (the actual count returned, not always 5); an
// empty return in a positive case scores 0 (spec §9).
export function precisionAt5({ retrievedIds, judgmentMap }) {
  const numberReturned = retrievedIds.length
  if (numberReturned === 0) return 0
  const grade2Returned = retrievedIds.filter((id) => judgmentMap.get(id) === 2).length
  return grade2Returned / numberReturned
}

function dcgAt5(relevances) {
  return relevances.slice(0, 5).reduce((sum, relevance, index) => {
    const rank = index + 1
    return sum + (Math.pow(2, relevance) - 1) / Math.log2(rank + 1)
  }, 0)
}

// NDCG@5 = DCG/IDCG (spec §9). Grade 1 contributes gain but is not counted
// as pertinent for recall/precision. Ideal ordering places every grade-2
// judgment before every grade-1 judgment. Returns null when IDCG is zero
// (no grade-1 or grade-2 judgments at all, e.g. a true no-result case) so
// callers can skip it from the macro average rather than dividing by zero.
export function ndcgAt5({ retrievedIds, judgmentMap }) {
  const relevances = retrievedIds.map((id) => judgmentMap.get(id) ?? 0)
  const dcg = dcgAt5(relevances)

  const grade2Count = [...judgmentMap.values()].filter((j) => j === 2).length
  const grade1Count = [...judgmentMap.values()].filter((j) => j === 1).length
  const idealRelevances = [...Array(grade2Count).fill(2), ...Array(grade1Count).fill(1)]
  const idcg = dcgAt5(idealRelevances)

  if (idcg === 0) return null
  return dcg / idcg
}

// MRR of the first grade-2 result (spec §9): advisory only, never gated on.
export function mrr({ retrievedIds, judgmentMap }) {
  const rank = retrievedIds.findIndex((id) => judgmentMap.get(id) === 2)
  return rank === -1 ? 0 : 1 / (rank + 1)
}

// Macro average over defined (non-null/undefined) values only; an empty
// input averages to 0 rather than NaN so gate comparisons stay well-formed.
export function macroAverage(values) {
  const defined = (values || []).filter((v) => v !== null && v !== undefined)
  if (defined.length === 0) return 0
  return defined.reduce((sum, v) => sum + v, 0) / defined.length
}
