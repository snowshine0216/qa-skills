// Pure: load -> filter -> deterministic token-overlap rank -> limit. No I/O.

const DEFAULT_LIMIT = 20

export function tokenize(text) {
  return String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

export function overlapScore(queryTokens, docTokens) {
  const docSet = new Set(docTokens)
  return new Set(queryTokens.filter((t) => docSet.has(t))).size
}

export function queryCore(inventory, filter) {
  const { keywords, type, feature, limit = DEFAULT_LIMIT, requireKeywordMatch = false } = filter ?? {}
  let rows = (inventory.objects ?? [])
    .filter((o) => (type ? o.object_type === type : true))
    .filter((o) => (feature ? (o.feature_tags ?? []).includes(feature) : true))

  if (keywords && keywords.trim() !== '') {
    const qTokens = tokenize(keywords)
    let scored = rows.map((o, idx) => ({
      o, idx, score: overlapScore(qTokens, tokenize(`${o.name} ${o.folder_path}`)),
    }))
    // requireKeywordMatch turns this into a true search: drop non-matches rather than
    // padding the result with zero-overlap rows up to the limit.
    if (requireKeywordMatch) scored = scored.filter((s) => s.score > 0)
    scored.sort((a, b) => (b.score - a.score) || (a.o.name < b.o.name ? -1 : a.o.name > b.o.name ? 1 : a.idx - b.idx))
    rows = scored.map((s) => s.o)
  }
  return rows.slice(0, limit)
}
