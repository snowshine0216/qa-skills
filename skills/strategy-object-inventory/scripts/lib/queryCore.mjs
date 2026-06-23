// Pure: load -> filter -> deterministic token-overlap rank -> limit. No I/O.

const DEFAULT_LIMIT = 20

// Insert a boundary at camelCase transitions (mdxReport -> "mdx Report") and at
// acronym-to-word seams (MDXReport -> "MDX Report") so a concatenated object name
// is searchable by its constituent keyword (e.g. "mdx").
function splitCamel(text) {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
}

export function tokenize(text) {
  return splitCamel(String(text ?? '')).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

export function overlapScore(queryTokens, docTokens) {
  const docSet = new Set(docTokens)
  return new Set(queryTokens.filter((t) => docSet.has(t))).size
}

// The corpus a keyword is scored against. capabilities + object_type + feature_tags
// carry the authoritative signal (e.g. an "mdx" capability, a "report" type) that the
// display name may not spell out, so they are searchable alongside name + folder_path.
function searchableText(o) {
  return [
    o.name,
    o.folder_path,
    o.object_type,
    ...(o.capabilities ?? []),
    ...(o.feature_tags ?? []),
  ].filter(Boolean).join(' ')
}

export function queryCore(inventory, filter) {
  // `requireKeywordMatch` (from the env-wide reuse search) is accepted for backward
  // compatibility but is now implied: a keyword search always drops zero-overlap rows
  // rather than padding the result up to the limit.
  const { keywords, type, feature, limit = DEFAULT_LIMIT } = filter ?? {}
  const allObjects = inventory.objects ?? []
  let rows = allObjects
    .filter((o) => (type ? o.object_type === type : true))
    .filter((o) => (feature ? (o.feature_tags ?? []).includes(feature) : true))

  if (keywords && keywords.trim() !== '') {
    // A keyword token that exactly names an object_type present in this env is a hard
    // type filter (so "mdx report" means capability=mdx AND type=report); the remaining
    // tokens are the term search ranked over the corpus.
    const knownTypes = new Set(allObjects.map((o) => o.object_type).filter(Boolean))
    const qTokens = tokenize(keywords)
    const typeTokens = new Set(qTokens.filter((t) => knownTypes.has(t)))
    const termTokens = qTokens.filter((t) => !typeTokens.has(t))

    if (typeTokens.size) rows = rows.filter((o) => typeTokens.has(o.object_type))

    if (termTokens.length) {
      const scored = rows
        .map((o, idx) => ({ o, idx, score: overlapScore(termTokens, tokenize(searchableText(o))) }))
        .filter((s) => s.score > 0)
      scored.sort((a, b) => (b.score - a.score) || (a.o.name < b.o.name ? -1 : a.o.name > b.o.name ? 1 : a.idx - b.idx))
      rows = scored.map((s) => s.o)
    }
  }
  return rows.slice(0, limit)
}
