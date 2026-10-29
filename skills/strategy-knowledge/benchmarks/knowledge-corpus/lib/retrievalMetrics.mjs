const round = (value) => Number(value.toFixed(6))
const gain = (relevant, index) => relevant ? 1 / Math.log2(index + 2) : 0

export function computeRetrievalMetrics(selected, positives, negatives, limit) {
  const top = (selected || []).slice(0, limit)
  const positiveSet = new Set(positives || [])
  const negativeSet = new Set(negatives || [])
  const relevant = top.filter((id) => positiveSet.has(id))
  const recall = positiveSet.size ? relevant.length / positiveSet.size : (top.length === 0 ? 1 : 0)
  const precision = top.length ? relevant.length / top.length : (positiveSet.size === 0 ? 1 : 0)
  const dcg = top.reduce((total, id, index) => total + gain(positiveSet.has(id), index), 0)
  const idealCount = Math.min(positiveSet.size, limit)
  const idcg = Array.from({ length: idealCount }).reduce((total, _, index) => total + gain(true, index), 0)
  return {
    recall: round(recall),
    precision: round(precision),
    ndcg: round(idcg ? dcg / idcg : (top.length === 0 ? 1 : 0)),
    ranks: Object.fromEntries([...positiveSet].map((id) => [id, top.indexOf(id) + 1 || null])),
    negative_hits: top.filter((id) => negativeSet.has(id)),
  }
}
