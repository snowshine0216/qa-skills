// Self-contained reproduction of the OLD weak sibling-plan filter (deleted in
// Wave F1: scripts/lib/siblingPlanFetch.mjs) for offline evaluation baseline
// comparison only (spec §9, plan Task 18). Never imported by production
// code, and never mutates any input. This intentionally re-derives the
// pre-ranker behavior exactly as it shipped:
//   - match terms = lowercased Jira labels + lowercased summary words >= 4
//     chars, deduped;
//   - a candidate is retained when its title contains ANY term as a bare
//     substring (no phrase/distinctive-token concept, no relevance score);
//   - matches sort by `folder_title` descending (the old month-folder-name
//     sort) and are capped.

export function deriveSiblingMatchTerms(task) {
  const labels = (task?.jira_labels || []).map((l) => String(l).toLowerCase())
  const words = String(task?.feature_summary || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
  return [...new Set([...labels, ...words])]
}

// Candidates lacking `folder_title` sort last: the empty-string key
// string-compares below every real "YY.MM"-shaped folder name, and
// Array.prototype.sort's guaranteed stability keeps their relative input
// order among themselves.
function folderSortKey(candidate) {
  return candidate?.folder_title ?? ''
}

function byFolderTitleDescending(a, b) {
  const keyA = folderSortKey(a)
  const keyB = folderSortKey(b)
  if (keyA === keyB) return 0
  return keyA < keyB ? 1 : -1
}

export function legacySelect({ profile, task, candidates, cap = 5 }) {
  const source = task || profile || {}
  const terms = deriveSiblingMatchTerms(source)
  if (terms.length === 0) return []

  const matched = (candidates || []).filter((candidate) => {
    const title = String(candidate?.title || '').toLowerCase()
    return terms.some((term) => term.length > 0 && title.includes(term))
  })

  return [...matched]
    .sort(byFolderTitleDescending)
    .slice(0, cap)
    .map((candidate) => candidate.page_id)
}
