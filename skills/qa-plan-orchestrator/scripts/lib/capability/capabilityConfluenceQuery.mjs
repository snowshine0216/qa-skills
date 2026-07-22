// Confluence CQL-query construction + search-hit classification/selection,
// split out of capabilityFetchHelpers.mjs (Batch 2 decomposition). All pure —
// no I/O, no clock, no subprocess. Composed by capabilityFetchRunner.mjs's
// Confluence adapter.

// Pure: first-occurrence-order dedupe.
function dedupeInOrder(values) {
  const seen = new Set()
  const out = []
  for (const value of values) {
    if (seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}

// Pure: THE page-id selection contract, in exactly one place — 0 candidates
// is "no match" (empty), exactly 1 proceeds, >1 is ambiguous (error). Never
// guesses among candidates, and never ranks them: widening reach must not
// license binding a fuzzy match to real evidence (ADR 0025 §4). Deduped
// first, so the same page returned twice is one hit, not a false ambiguity.
export function classifyPageIdCandidates(ids) {
  const unique = dedupeInOrder(ids || [])
  if (unique.length === 0) return { status: 'empty', pageId: null }
  if (unique.length > 1) return { status: 'error', pageId: null, reason: 'ambiguous', ids: unique }
  return { status: 'ok', pageId: unique[0] }
}

// Step 3 (plan 2026-07-18): classifies STRUCTURED Confluence search rows
// ({id, title, excerpt} as mapped by lib/confluence/read-client.mjs's
// mapSearchRow) into empty | single | ambiguous. This REPLACES the old
// selectConfluencePageIdFromRows, whose `>1 = error` rule made a multi-hit a
// hard failure. The operator's decision (2026-07-18) is that a multi-hit is a
// SUCCESS path: `ambiguous` carries the FULL deduped {id,title,excerpt} hit
// list so a summarizer can SELECT the related page(s) — up to K, clamped by
// clampSelectedHitIds below — WITHOUT a second fetch (title/excerpt are already
// in the `find` output).
//
// Rows, never raw CLI stdout, is the whole point. This lane previously
// text-scanned `confluence search`'s stdout with a blind /\d{5,}/g regex.
// Unlike `find`'s output, a search result carries a free-text EXCERPT, so a
// single unique hit whose excerpt merely mentioned a build number
// ("Supported since build 11060700...") yielded two "ids" and was refused as
// ambiguous. Reading the id from its own structured field makes that class of
// bug impossible, and removes any dependency on the unpinned confluence-cli's
// stdout format.
export function classifyConfluenceFind(rows) {
  const seen = new Set()
  const hits = []
  for (const row of rows || []) {
    const id = String(row?.id ?? '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    hits.push({ id, title: row?.title ?? '', excerpt: row?.excerpt ?? '' })
  }
  if (hits.length === 0) return { status: 'empty', hits: [] }
  if (hits.length === 1) return { status: 'single', hits, pageId: hits[0].id }
  return { status: 'ambiguous', hits }
}

// Pure: the summarizer's typical selection is 1-3 pages; CONFLUENCE_SELECT_CEILING
// is a hard COST guard (not a visibility cap — the summarizer already SAW every
// hit's title/excerpt), so a runaway selection can never export/summarize more
// than 10 bodies.
export const CONFLUENCE_SELECT_CEILING = 10

// Pure: normalize a summarizer's selected id list against the actual hit set —
// drop ids that are not real hits, dedupe, and clamp to the ceiling. This is
// the trust boundary on the (response-only) summarizer's selection: the runner
// only ever exports pages the search actually returned.
export function clampSelectedHitIds(selectedIds, hits, ceiling = CONFLUENCE_SELECT_CEILING) {
  const valid = new Set((hits || []).map((h) => String(h?.id ?? '').trim()).filter(Boolean))
  const seen = new Set()
  const out = []
  for (const raw of selectedIds || []) {
    const id = String(raw ?? '').trim()
    if (!id || !valid.has(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= ceiling) break
  }
  return out
}

// Pure: CQL literals are double-quoted, so a reference containing a quote or
// backslash must be escaped or it breaks out of the literal. Mirrors the
// escaping in sibling/ranker.mjs's buildSiblingQueries (kept local rather
// than exported across lanes — it is a one-line string escape, and importing
// the sibling ranker here would couple two unrelated retrieval lanes).
function escapeCql(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

// Pure: the capability lane's full-text CQL. `siteSearch ~` is the same
// relevance-ranked full-text operator buildSiblingQueries uses; unlike the
// sibling lane there is no `ancestor` to scope by, since a legacy_reference
// phrase may live anywhere in the wiki.
export function buildCapabilitySearchCql(reference) {
  return `type = page AND siteSearch ~ "${escapeCql(reference)}"`
}
