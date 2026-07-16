// Candidate discovery: search ∪ bounded month-folder catalog (spec §5,
// plan Task 11a). I/O edge — every remote call goes through injected
// `deps.searchPages` / `deps.listChildren`, already bound to a resolved
// Confluence config by the caller; this module never touches fetch/env
// itself. `parseCandidateKey`, `isFolderOrIndexPage`, and `catalogStats`
// are pure and exported for direct reuse/testing.

import { computeIdf } from './tokenize.mjs'

const SEARCH_PAGE_LIMIT = 50
const FOLDER_PAGE_LIMIT = 50
const NEWEST_FOLDER_COUNT = 12

const CANDIDATE_KEY_RE = /^\s*([A-Za-z][A-Za-z0-9]*-\d+)/
const MONTH_FOLDER_RE = /^\s*(\d{2})[._](\d{2})\s*$/

export function parseCandidateKey(title) {
  const match = CANDIDATE_KEY_RE.exec(String(title ?? ''))
  return match ? match[1] : null
}

function parseMonthFolder(title) {
  const match = MONTH_FOLDER_RE.exec(String(title ?? ''))
  return match ? Number(match[1] + match[2]) : null
}

// A folder-shaped title (bare "YY.MM"/"YY_MM") never becomes a sibling
// candidate, even if Confluence search happens to surface it directly.
export function isFolderOrIndexPage(row) {
  return parseMonthFolder(row?.title) !== null
}

async function paginateAll(fetchFn, baseArgs) {
  const rows = []
  let start = 0
  for (;;) {
    const page = await fetchFn({ ...baseArgs, start })
    rows.push(...page.rows)
    if (page.nextStart == null) break
    start = page.nextStart
  }
  return rows
}

async function collectSearchRows({ queries, deps, signal }) {
  const rows = []
  for (const cql of queries || []) {
    rows.push(...(await paginateAll(deps.searchPages, { cql, limit: SEARCH_PAGE_LIMIT, signal })))
  }
  return rows
}

async function collectFolderRows({ indexPageId, deps, signal }) {
  const folderRows = await paginateAll(deps.listChildren, { pageId: indexPageId, limit: FOLDER_PAGE_LIMIT, signal })
  const parseableFolders = folderRows
    .map((row) => ({ row, recency: parseMonthFolder(row.title) }))
    .filter((entry) => entry.recency !== null)
    .sort((a, b) => b.recency - a.recency)
    .slice(0, NEWEST_FOLDER_COUNT)

  const rows = []
  for (const { row: folder, recency } of parseableFolders) {
    const children = await paginateAll(deps.listChildren, { pageId: folder.id, limit: FOLDER_PAGE_LIMIT, signal })
    for (const child of children) {
      rows.push({ id: child.id, title: child.title, recency, folder_id: folder.id, folder_title: folder.title })
    }
  }
  return rows
}

// Search rows contribute the excerpt; folder rows contribute
// parent/recency. Merging is order-independent: a field is only
// overwritten when the incoming row actually carries it.
function mergeInto(map, row, { withExcerpt }) {
  const existing = map.get(row.id) || {}
  const merged = { ...existing, page_id: row.id, title: row.title ?? existing.title }
  if (withExcerpt) merged.excerpt = row.excerpt ?? ''
  if (row.recency !== undefined) merged.recency = row.recency
  if (row.folder_id !== undefined) merged.folder_id = row.folder_id
  if (row.folder_title !== undefined) merged.folder_title = row.folder_title
  map.set(row.id, merged)
}

function buildCandidateList(searchRows, folderRows) {
  const map = new Map()
  for (const row of searchRows) mergeInto(map, row, { withExcerpt: true })
  for (const row of folderRows) mergeInto(map, row, { withExcerpt: false })
  return [...map.values()].map((row) => ({
    ...row,
    excerpt: row.excerpt ?? '',
    page_key: parseCandidateKey(row.title),
  }))
}

// M1 (adversarial review): parseCandidateKey extracts the key with a
// case-insensitive character class, so the exclusion comparison must be
// case-insensitive too — a differently-cased self-reference title (e.g.
// "bcin-8171 - Something" when profile.current_key is "BCIN-8171") must
// still be excluded. Guards null/undefined on both sides.
function isSameKey(pageKey, currentKey) {
  if (!pageKey || !currentKey) return false
  return String(pageKey).toUpperCase() === String(currentKey).toUpperCase()
}

export async function discoverCandidates({ profile, queries, indexPageId, deps, signal }) {
  const sources = []
  let searchRows = []
  let folderRows = []

  try {
    searchRows = await collectSearchRows({ queries, deps, signal })
    sources.push({ name: 'search', ok: true })
  } catch (err) {
    sources.push({ name: 'search', ok: false, error: err?.message || String(err) })
  }

  try {
    folderRows = await collectFolderRows({ indexPageId, deps, signal })
    sources.push({ name: 'folder-catalog', ok: true })
  } catch (err) {
    sources.push({ name: 'folder-catalog', ok: false, error: err?.message || String(err) })
  }

  const currentKey = profile?.current_key ?? null
  const candidates = buildCandidateList(searchRows, folderRows).filter(
    (row) => !isSameKey(row.page_key, currentKey) && !isFolderOrIndexPage(row),
  )

  return { candidates, degraded: sources.some((s) => !s.ok), sources }
}

// Document frequency over the deduplicated bounded catalog (spec §5): the
// exact candidate rows returned by discoverCandidates, title + excerpt only.
export function catalogStats(candidates) {
  const rows = candidates || []
  const recencies = rows.map((r) => r.recency).filter((r) => r != null)
  return {
    N: rows.length,
    oldestYYMM: recencies.length > 0 ? Math.min(...recencies) : null,
    idf: computeIdf(rows),
  }
}
