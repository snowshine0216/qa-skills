// skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs
import { describe, it, expect } from 'vitest'
import { buildWikiQuery, classifyGaps } from '../lib/wikiQueryBuilder.mjs'

describe('wikiQueryBuilder.buildWikiQuery', () => {
  it('uses scenario titles as primary query terms', () => {
    const parsedPlan = {
      title: 'BCED-4945 Prompt File Import',
      categories: ['Core Functional Flows'],
      scenarios: [
        { id: 'scenario-01', title: 'Import 3-column CSV prompt file', category: 'Core Functional Flows', subcategory: 'Prompt Import' },
        { id: 'scenario-02', title: 'Attribute qualification prompt with large element set', category: 'Core Functional Flows', subcategory: 'Prompt Import' },
      ],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    expect(queryTerms).toContain('prompt')
    expect(queryTerms).toContain('import')
    expect(queryTerms).toContain('csv')
    expect(queryTerms).toContain('attribute')
    expect(queryTerms).toContain('qualification')
  })

  it('drops generic plan category tokens (stopwords)', () => {
    const parsedPlan = {
      title: '',
      categories: ['Core Functional Flows', 'Regression / Known Risks', 'Compatibility', 'Performance / Resilience', 'i18n'],
      scenarios: [{ id: 'scenario-01', title: 'Prompt file import works', subcategory: 'Prompt Import' }],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    expect(queryTerms).not.toContain('core')
    expect(queryTerms).not.toContain('functional')
    expect(queryTerms).not.toContain('flows')
    expect(queryTerms).not.toContain('regression')
    expect(queryTerms).not.toContain('compatibility')
    expect(queryTerms).not.toContain('performance')
    expect(queryTerms).not.toContain('resilience')
  })

  it('drops common English filler words that inflate off-topic search_text matches', () => {
    // These tokens appear in nearly every article's body and match as substrings,
    // letting unrelated articles rank above the threshold.
    const parsedPlan = {
      title: '',
      categories: [],
      scenarios: [
        { id: 'scenario-01', title: 'User can not submit form but still opens dialog', subcategory: 'x' },
        { id: 'scenario-02', title: 'Uploading shows both pre and post states using standard flow', subcategory: 'x' },
      ],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    for (const stop of ['user', 'can', 'not', 'but', 'still', 'opens', 'shows', 'both', 'pre', 'post', 'using', 'standard', 'all', 'does', 'out']) {
      expect(queryTerms).not.toContain(stop)
    }
  })

  it('drops tokens shorter than 3 characters (single letters, short noise)', () => {
    // Single-letter "e" and "g" and 2-char "no", "ok", "ui", "id" match substrings
    // in nearly any title or search_text — they should never reach the scorer.
    const parsedPlan = {
      title: '',
      categories: [],
      scenarios: [
        { id: 'scenario-01', title: 'Renders e g renamed exe no ok ui id behavior', subcategory: 'x' },
      ],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    for (const short of ['e', 'g', 'no', 'ok', 'ui', 'id']) {
      expect(queryTerms).not.toContain(short)
    }
    // Keep legitimate 3-char domain tokens.
    expect(queryTerms).toContain('exe')
  })

  it('drops 2-char numeric tokens (dates/section numbers) via min-length rule', () => {
    const parsedPlan = {
      title: '',
      categories: [],
      scenarios: [
        { id: 'scenario-01', title: 'Ticket 4945 pre 26 05 with 300 entries', subcategory: 'x' },
      ],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    // Short numbers (< 3 digits) are noise.
    expect(queryTerms).not.toContain('05')
    expect(queryTerms).not.toContain('26')
    // 3+ digit numbers may carry signal (limits like 300, ticket IDs like 4945).
    expect(queryTerms).toContain('300')
    expect(queryTerms).toContain('4945')
  })

  it('deduplicates terms across scenarios and knowledgeRequired', () => {
    const parsedPlan = {
      title: '',
      categories: [],
      scenarios: [
        { id: 'scenario-01', title: 'Prompt import works', subcategory: 'Prompt Import' },
        { id: 'scenario-02', title: 'Prompt import regression', subcategory: 'Prompt Import' },
      ],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: ['prompt', 'import'] })
    const counts = queryTerms.reduce((acc, t) => ({ ...acc, [t]: (acc[t] || 0) + 1 }), {})
    expect(counts.prompt).toBe(1)
    expect(counts.import).toBe(1)
  })

  it('keeps canonical tag tokens even when they overlap with category headings', () => {
    // "library" is both a canonical tag AND a generic category name — keep it.
    const parsedPlan = {
      title: '',
      categories: ['Library', 'Core Functional Flows'],
      scenarios: [{ id: 'scenario-01', title: 'Library prompt behavior', subcategory: 'Library' }],
    }
    const { queryTerms } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    expect(queryTerms).toContain('library')
  })

  it('emits gapSeeds as multi-word phrases from scenario titles', () => {
    const parsedPlan = {
      title: '',
      categories: [],
      scenarios: [
        { id: 'scenario-01', title: 'Attribute qualification prompt with large element set', subcategory: 'Prompt Import' },
        { id: 'scenario-02', title: 'Expression constant prompt', subcategory: 'Prompt Import' },
        { id: 'scenario-03', title: 'CSV multi-delimiter parsing', subcategory: 'Prompt Import' },
      ],
    }
    const { gapSeeds } = buildWikiQuery({ parsedPlan, knowledgeRequired: [] })
    expect(gapSeeds).toContain('attribute qualification prompt')
    expect(gapSeeds).toContain('expression constant prompt')
    expect(gapSeeds).toContain('csv multi-delimiter')
  })

  it('returns empty arrays when parsedPlan has no scenarios', () => {
    const { queryTerms, gapSeeds } = buildWikiQuery({ parsedPlan: { title: '', categories: [], scenarios: [] }, knowledgeRequired: [] })
    expect(queryTerms).toEqual([])
    expect(gapSeeds).toEqual([])
  })
})

describe('wikiQueryBuilder.classifyGaps', () => {
  it('returns uncovered for a seed whose words match no article title or tag', () => {
    const gapSeeds = ['attribute qualification prompt', 'prompt file import']
    const articles = [
      { slug: 'prompt-file-import-datatransfer', title: 'Prompt File Import via DataTransfer', tags: ['prompt', 'import'] },
    ]
    const { covered, uncovered } = classifyGaps({ gapSeeds, articles })
    expect(covered).toContain('prompt file import')
    expect(uncovered).toContain('attribute qualification prompt')
  })

  it('marks a seed covered when at least 2 of its words overlap with an article title or tags', () => {
    const gapSeeds = ['session expiry handling']
    const articles = [
      { slug: 'session-timeout-handling', title: 'Session Timeout Handling', tags: ['session'] },
    ]
    const { covered, uncovered } = classifyGaps({ gapSeeds, articles })
    expect(covered).toContain('session expiry handling')
    expect(uncovered).not.toContain('session expiry handling')
  })

  it('returns all seeds as uncovered when articles array is empty', () => {
    const gapSeeds = ['a b c', 'd e f']
    const { covered, uncovered } = classifyGaps({ gapSeeds, articles: [] })
    expect(covered).toEqual([])
    expect(uncovered).toEqual(['a b c', 'd e f'])
  })
})
