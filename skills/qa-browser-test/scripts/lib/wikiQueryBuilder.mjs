// skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs
import { CANONICAL_TAGS } from '../../../strategy-knowledge/scripts/lib/tagRegistry.mjs'

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'to', 'from', 'on', 'in',
  'at', 'by', 'as', 'is', 'it', 'its', 'be', 'are', 'was', 'were', 'has', 'have',
  'after', 'before', 'during', 'while', 'when', 'where', 'which', 'that', 'this',
  'via', 'vs', 'per',
  'core', 'functional', 'flows', 'flow',
  'regression', 'known', 'risks', 'risk',
  'compatibility', 'performance', 'resilience',
  'i18n', 'localization', 'locale',
  'coverage', 'tests', 'test', 'testing',
  'scenario', 'scenarios',
  'new', 'existing', 'basic', 'advanced',
  'large', 'element', 'set', 'parsing',
  'works', 'handling', 'behavior',
  'same', 'second', 'browser', 'open', 'click', 'confirm',
])

function tokenize(text) {
  if (!text) return []
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function filterTokens(tokens) {
  return tokens.filter(t => {
    if (!STOPWORDS.has(t)) return true
    return CANONICAL_TAGS.has(t)
  })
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
