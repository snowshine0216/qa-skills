// Pure deterministic tokenizer, phrase extractor, and IDF calculator
// (spec §4/§5, plan Task 2). No fs, no I/O, no shared mutable state.

// Domain-specific corpus-common framing words named verbatim in spec §4/§1,
// plus a standard English stopword list so that grammatical function words
// (which are not stemmed or removed during tokenization) never get counted
// as "distinctive" or dominate phrase extraction. Consistent with the
// repository's existing KEYWORD_STOPWORDS pattern in featureKeywordBag.mjs.
const DOMAIN_GENERIC_WORDS = [
  'ability',
  'support',
  'enhance',
  'enhancement',
  'report',
  'library',
  'object',
  'display',
  'feature',
  'grid',
]

const ENGLISH_STOPWORDS = [
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'so', 'if', 'as', 'at', 'by',
  'for', 'from', 'in', 'into', 'of', 'on', 'to', 'with', 'is', 'are', 'was',
  'were', 'be', 'been', 'being', 'has', 'have', 'had', 'this', 'that',
  'these', 'those', 'it', 'its', 'their', 'our', 'your', 'you', 'we', 'they',
  'will', 'shall', 'can', 'must', 'should', 'would', 'could', 'not', 'no',
  'all', 'any', 'also', 'other', 'such', 'same', 'more', 'most', 'some',
  'only', 'than', 'then', 'when', 'where', 'which', 'who', 'whom', 'about',
]

export const GENERIC_TOKENS = new Set([...DOMAIN_GENERIC_WORDS, ...ENGLISH_STOPWORDS])

// Jira keys ("BCIN-8171") must survive punctuation-stripping as one atomic
// token. Matched before lowercasing/punctuation removal and restored after.
// A named placeholder (not a bare number) avoids colliding with plain
// numeric tokens that happen to appear in the source text.
const JIRA_KEY_RE = /[A-Za-z][A-Za-z0-9]*-\d+/g
const PLACEHOLDER_PREFIX = 'jirakeyplaceholder'
const PLACEHOLDER_TOKEN_RE = new RegExp('^' + PLACEHOLDER_PREFIX + '(\\d+)$')

function protectJiraKeys(normalized) {
  const keys = []
  const withPlaceholders = normalized.replace(JIRA_KEY_RE, (match) => {
    const idx = keys.length
    keys.push(match.toLowerCase())
    return ' ' + PLACEHOLDER_PREFIX + idx + ' '
  })
  return { withPlaceholders, keys }
}

function restoreJiraKeys(token, keys) {
  const match = PLACEHOLDER_TOKEN_RE.exec(token)
  return match ? keys[Number(match[1])] : token
}

export function tokenize(text) {
  const normalized = String(text ?? '').normalize('NFKC')
  const { withPlaceholders, keys } = protectJiraKeys(normalized)
  const lowered = withPlaceholders.toLowerCase()
  const punctuationToSpace = lowered.replace(/[^\p{L}\p{N} ]+/gu, ' ')
  const rawTokens = punctuationToSpace.trim().split(/\s+/).filter(Boolean)

  const seen = new Set()
  const result = []
  for (const rawToken of rawTokens) {
    const token = restoreJiraKeys(rawToken, keys)
    if (seen.has(token)) continue
    seen.add(token)
    result.push(token)
  }
  return result
}

export function distinctiveTokens(tokens, { generic }) {
  const seen = new Set()
  const result = []
  for (const token of tokens || []) {
    if (generic.has(token)) continue
    if (token.length < 3) continue
    if (seen.has(token)) continue
    seen.add(token)
    result.push(token)
  }
  return result
}

function hasNonGenericToken(windowTokens, generic) {
  return windowTokens.some((t) => !generic.has(t))
}

function collectWindows(tokens, size) {
  const windows = []
  for (let start = 0; start + size <= tokens.length; start += 1) {
    windows.push({ tokens: tokens.slice(start, start + size), position: start })
  }
  return windows
}

// Contiguous bigrams/trigrams per source, plus (for `wholeValue` sources
// longer than a trigram) the entire source joined as one phrase. Each
// candidate must contain at least one non-generic token (spec §4).
export function extractPhrases(sources, { generic }) {
  const candidates = []
  ;(sources || []).forEach((source, sourceIndex) => {
    const tokens = source.tokens || []
    const windows = [...collectWindows(tokens, 2), ...collectWindows(tokens, 3)]
    if (source.wholeValue && tokens.length > 3) {
      windows.push({ tokens, position: 0 })
    }
    for (const window of windows) {
      if (!hasNonGenericToken(window.tokens, generic)) continue
      candidates.push({
        phrase: window.tokens.join(' '),
        length: window.tokens.length,
        sourceIndex,
        position: window.position,
      })
    }
  })

  const firstBySeenPhrase = new Map()
  for (const candidate of candidates) {
    if (!firstBySeenPhrase.has(candidate.phrase)) firstBySeenPhrase.set(candidate.phrase, candidate)
  }

  return [...firstBySeenPhrase.values()]
    .sort((a, b) => {
      if (b.length !== a.length) return b.length - a.length
      if (a.sourceIndex !== b.sourceIndex) return a.sourceIndex - b.sourceIndex
      if (a.position !== b.position) return a.position - b.position
      return a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0
    })
    .map((c) => c.phrase)
}

// Binary (presence-only) document frequency over title+excerpt tokens.
export function computeIdf(catalogRows) {
  const rows = catalogRows || []
  const N = rows.length
  const df = new Map()
  for (const row of rows) {
    const rowTokens = new Set([...tokenize(row.title || ''), ...tokenize(row.excerpt || '')])
    for (const token of rowTokens) {
      df.set(token, (df.get(token) || 0) + 1)
    }
  }
  const idf = new Map()
  for (const [token, docFreq] of df) {
    idf.set(token, Math.log((N + 1) / (docFreq + 1)) + 1)
  }
  return idf
}
