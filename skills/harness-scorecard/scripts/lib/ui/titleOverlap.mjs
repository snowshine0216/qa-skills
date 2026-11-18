// Title overlap between a defect and a case, issue or excluded item (SPEC-data-accuracy §4.7).
// Pure. Overlap = |A∩B| / min(|A|,|B|) over lowercase alphanumeric tokens longer than two
// characters, leading `[Area]` tags stripped, a small stopword list dropped. A match is only a
// hint: callers label it "not confirmed".
export const OVERLAP_THRESHOLD = 0.3

const STOPWORDS = new Set(
  'the a an in on of to and when is it with for after shows show from by as at be not or its this that are'.split(' '),
)
const LEADING_TAGS = /^(\s*\[[^\]]*\])+/

export const titleTokens = (title) => new Set(
  String(title ?? '').toLowerCase().replace(LEADING_TAGS, '').replace(/[^a-z0-9]+/g, ' ')
    .split(' ').filter((t) => t.length > 2 && !STOPWORDS.has(t)),
)

export const titleOverlap = (a, b) => {
  const A = titleTokens(a)
  const B = titleTokens(b)
  const smaller = Math.min(A.size, B.size)
  if (smaller === 0) return 0
  return [...A].filter((t) => B.has(t)).length / smaller
}

const round2 = (n) => Math.round(n * 100) / 100

// A title of fewer than two tokens (a status-only heading such as `TC-128 — blocked`) is not a
// title: under the min() denominator its one word would score 1.0 against anything containing it.
const MIN_TOKENS = 2
const matchable = (title) => titleTokens(title).size >= MIN_TOKENS

// items: [{ title, ... }] → the best `limit` at or above the threshold, each with `score`.
export const closestByTitle = (title, items, { limit = 2, threshold = OVERLAP_THRESHOLD } = {}) => {
  if (!matchable(title)) return []
  return items.filter((item) => matchable(item.title))
    .map((item) => ({ ...item, score: round2(titleOverlap(title, item.title)) }))
    .filter((item) => item.score >= threshold)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
}
