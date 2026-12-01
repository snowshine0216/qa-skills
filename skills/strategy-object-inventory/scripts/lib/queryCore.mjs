// Pure: load -> filter -> deterministic token-overlap rank -> limit. No I/O.
import { gridSearchTerms, hasGridKind } from './gridLayout.mjs'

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

// The corpus a keyword is scored against. capabilities + feature_tags carry the authoritative
// signal (e.g. an "mdx" capability) that the display name may not spell out, so they are
// searchable alongside name + folder_path. A recorded grid layout adds its unit names and kinds, so
// "age groups" or "custom group" finds the report that carries one.
//
// object_type is deliberately NOT scored. It is low-cardinality (a handful of values across the
// whole env), so a token matching it discriminates nothing while matching every object of that
// type at once — a plan fixture named "Blank Report" would score every report in the inventory
// and crowd genuine matches out of the result limit. Callers narrow by type through the explicit
// `type` filter, which says so precisely.
function searchableText(o) {
  return [
    o.name,
    o.folder_path,
    ...(o.capabilities ?? []),
    ...(o.feature_tags ?? []),
    ...gridSearchTerms(o.grid),
  ].filter(Boolean).join(' ')
}

export function queryCore(inventory, filter) {
  // A keyword search always drops zero-overlap rows rather than padding the result up to the
  // limit, so a keyword query returns relevant matches only.
  const { keywords, type, feature, onGrid, limit = DEFAULT_LIMIT } = filter ?? {}
  const allObjects = inventory.objects ?? []
  let rows = allObjects
    .filter((o) => (type ? o.object_type === type : true))
    .filter((o) => (feature ? (o.feature_tags ?? []).includes(feature) : true))
    .filter((o) => (onGrid ? hasGridKind(o.grid, onGrid) : true))

  if (keywords && keywords.trim() !== '') {
    // Every keyword token is a term ranked over the corpus — including one that happens to name
    // an object_type. A type word is NOT inferred as a hard filter: keywords are often derived
    // rather than hand-typed (buildInventoryKeywords composes them from a plan's fixture names),
    // so a token like `prompt` is as likely to be an incidental fragment of `RPT_ValuePrompt` as
    // a statement of intent, and filtering on it silently empties the result (issue #347).
    // Such a token still earns its keep the honest way: `prompt` matching the capability
    // `expression-constant-prompt` is real evidence and ranks that row up. Callers that genuinely
    // mean type=report pass the explicit `type` filter above.
    // A keyword string carrying no tokens at all (pure punctuation) is zero evidence, not a
    // demand for zero results — rank nothing and leave the type/feature-filtered rows as they are.
    const termTokens = tokenize(keywords)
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
