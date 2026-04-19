const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'for', 'in', 'on',
  'to', 'with', 'at', 'by', 'from', 'is', 'are', 'be', 'as',
])

function tokenize(title) {
  const matches = String(title || '').toLowerCase().match(/\w+/g) || []
  return matches.filter(t => !STOP_WORDS.has(t))
}

function jaccard(a, b) {
  const setA = new Set(a)
  const setB = new Set(b)
  if (setA.size === 0 && setB.size === 0) return 0
  let intersection = 0
  for (const t of setA) if (setB.has(t)) intersection++
  const union = setA.size + setB.size - intersection
  return union === 0 ? 0 : intersection / union
}

function sharedTagCount(tagsA, tagsB) {
  const setA = new Set(tagsA || [])
  let count = 0
  for (const t of tagsB || []) if (setA.has(t)) count++
  return count
}

export function findMergeTarget({ catalogEntries, newFrontmatter }) {
  if (!Array.isArray(catalogEntries) || catalogEntries.length === 0) return null
  const newSource = newFrontmatter?.source || null

  if (newSource) {
    for (const entry of catalogEntries) {
      if (entry.source && entry.source === newSource) {
        return { target: entry, reason: 'same-source' }
      }
    }
  }

  const newTokens = tokenize(newFrontmatter?.title)
  const newTags = Array.isArray(newFrontmatter?.tags) ? newFrontmatter.tags : []

  let best = null
  let bestScore = -1
  for (const entry of catalogEntries) {
    if (entry.source && newSource && entry.source === newSource) continue
    const shared = sharedTagCount(entry.tags, newTags)
    if (shared < 2) continue
    const sim = jaccard(tokenize(entry.title), newTokens)
    if (sim < 0.4) continue
    const score = shared + sim
    if (score > bestScore) {
      bestScore = score
      best = entry
    }
  }

  return best ? { target: best, reason: 'tag-title-overlap' } : null
}
