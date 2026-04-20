// skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs
import { CANONICAL_TAGS } from '../../../strategy-knowledge/scripts/lib/tagRegistry.mjs'

// Tokens shorter than this are noise (single letters "e", "g", "s"; two-letter
// "no", "ok", "ui", "id") — these match substrings across nearly every article
// title/search_text, inflating scores for off-topic content.
const MIN_TOKEN_LEN = 3

const STOPWORDS = new Set([
  // Articles, prepositions, conjunctions
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'to', 'from', 'on', 'in',
  'at', 'by', 'as', 'is', 'it', 'its', 'be', 'are', 'was', 'were', 'has', 'have',
  'after', 'before', 'during', 'while', 'when', 'where', 'which', 'that', 'this',
  'via', 'vs', 'per',
  'but', 'yet', 'nor', 'though', 'although',
  // Modals and auxiliaries
  'can', 'cannot', 'should', 'must', 'may', 'will', 'would', 'could', 'shall',
  'does', 'did', 'doing', 'done', 'being', 'been',
  // Generic filler words that appear in almost every QA plan
  'user', 'users',
  'not', 'yes',
  'all', 'any', 'some', 'both', 'each', 'every', 'none', 'only', 'just',
  'still', 'also', 'too', 'then', 'thus', 'else', 'even',
  'out', 'off', 'pre', 'post', 'over', 'under',
  'other', 'others', 'same', 'another',
  'using', 'used', 'uses',
  'shows', 'opens',
  'standard',
  'first', 'second',
  // Plan-template headers (keep existing set)
  'core', 'functional', 'flows', 'flow',
  'regression', 'known', 'risks', 'risk',
  'compatibility', 'performance', 'resilience',
  'i18n', 'localization', 'locale',
  'coverage', 'tests', 'test', 'testing',
  'scenario', 'scenarios',
  'new', 'existing', 'basic', 'advanced',
  'large', 'element', 'set', 'parsing',
  'works', 'handling', 'behavior',
  'browser', 'click', 'confirm',
])

function tokenize(text) {
  if (!text) return []
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

// Pure: decide whether a tokenized term carries enough signal to be a query term.
// - Reject tokens shorter than MIN_TOKEN_LEN: 1-char ("e", "g", "s") and 2-char
//   ("no", "ok", "ui", "id", "05", "26") tokens match incidentally in search_text
//   and title substrings, inflating off-topic article scores.
// - Reject STOPWORDS unless they are also canonical domain tags
//   (e.g. "test" and "locale" stay because they are both stopwords and tags).
function isMeaningfulToken(t) {
  if (!t) return false
  if (t.length < MIN_TOKEN_LEN) return false
  if (STOPWORDS.has(t)) return CANONICAL_TAGS.has(t)
  return true
}

function filterTokens(tokens) {
  return tokens.filter(isMeaningfulToken)
}

function extractPhrase(title) {
  const tokens = filterTokens(tokenize(title))
  return tokens.length >= 2 ? tokens.join(' ') : ''
}

export function buildWikiQuery({ parsedPlan, knowledgeRequired = [] }) {
  const scenarios = parsedPlan?.scenarios || []
  if (scenarios.length === 0 && (knowledgeRequired || []).length === 0) {
    return { queryTerms: [], gapSeeds: [] }
  }

  const terms = new Set()
  for (const s of scenarios) {
    for (const tok of filterTokens(tokenize(s.title))) terms.add(tok)
  }
  for (const hint of knowledgeRequired || []) {
    for (const tok of filterTokens(tokenize(hint))) terms.add(tok)
  }

  const gapSeeds = []
  const seenSeeds = new Set()
  for (const s of scenarios) {
    const phrase = extractPhrase(s.title)
    if (phrase && !seenSeeds.has(phrase)) {
      seenSeeds.add(phrase)
      gapSeeds.push(phrase)
    }
  }

  return { queryTerms: [...terms], gapSeeds }
}

export function classifyGaps({ gapSeeds, articles }) {
  const articleVocabs = (articles || []).map(a => {
    const titleTokens = new Set(tokenize(a.title))
    for (const tag of a.tags || []) {
      const rawTag = String(tag).toLowerCase()
      titleTokens.add(rawTag)
      for (const part of rawTag.split('-')) if (part) titleTokens.add(part)
    }
    return titleTokens
  })

  const covered = []
  const uncovered = []
  for (const seed of gapSeeds || []) {
    const seedTokens = tokenize(seed)
    let hit = false
    for (const vocab of articleVocabs) {
      let overlap = 0
      for (const t of seedTokens) if (vocab.has(t)) overlap += 1
      if (overlap >= 2) { hit = true; break }
    }
    if (hit) covered.push(seed)
    else uncovered.push(seed)
  }
  return { covered, uncovered }
}
