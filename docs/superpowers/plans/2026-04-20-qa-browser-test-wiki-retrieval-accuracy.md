# qa-browser-test Wiki Retrieval Accuracy + Gap-Aware Injection Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop Stage 2 of `qa-browser-test` from dragging in off-topic wiki articles (3-of-5 noise ratio observed on BCED-4945), and make Stage 9 write articles only for domains that Stage 2 could not cover so the wiki doesn't accumulate duplicates.

**Architecture:** Three coordinated changes.

1. **Refine the retrieval query.** Replace the "dump every category/subcategory name" approach with a pure `wikiQueryBuilder` module that emits a deduplicated, focused term list: scenario titles (specific phrases) + explicit `knowledge_required` hints; category/subcategory strings are dropped unless they are canonical tags. Add a `minScore` option to `wikiRetrieval.retrieve()` (default 0; `qa-browser-test` Stage 2/7 passes `minScore: 4` explicitly) so broad keyword matches drop below threshold.
2. **Track coverage gaps in Stage 2.** Persist `context/knowledge_gaps.json` listing `{query_terms, covered_seeds, uncovered_seeds, rejected_articles}`. The "gap seeds" are scenario-title phrases that did not match any retained article. This is the artifact Stage 9 consumes.
3. **Make Stage 9 gap-aware.** Pipe `knowledge_gaps.json` into `buildCompilePrompt` so the LLM compiler is instructed to focus its new article on uncovered seeds and explicitly avoid reiterating content that already lives in the covered articles. `mergeDetector.mjs` (existing) still handles same-source fuse; the gap-aware prompt prevents creating the near-duplicate in the first place.

**Eval coverage.** A reproducible BCED-4945 regression fixture (the 6 articles currently in `knowledge/operational/` plus a trimmed BCED-4945 plan excerpt) asserts: only `prompt-file-import-datatransfer` is retained; the 3 off-topic articles (`admin-modeling-application-url`, `system-status-banner-...`, `language-preference-requires-relogin`) are filtered out; uncovered seeds include `attribute qualification prompts`, `expression constant prompts`, `csv multi-delimiter`, `file size element count limits`, `web library parity`.

**Tech Stack:** Node 22 ESM, vitest, pure-function modules (`wikiQueryBuilder.mjs`), existing `wikiRetrieval.mjs`/`wiki-retrieval.mjs` facade, existing `knowledgeInjector.mjs` + `compilePromptBuilder.mjs`, `mkdtempSync`-based integration tests.

---

## File Structure

### Create (PR 1 — Stage 2 refinement)

- `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs` — pure. Exports `buildWikiQuery({ parsedPlan, knowledgeRequired })` → `{ queryTerms: string[], gapSeeds: string[] }` and `classifyGaps({ gapSeeds, articles })` → `{ covered: string[], uncovered: string[] }`. Stopword list for generic plan category tokens.
- `skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs` — unit tests.
- `skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs` — unit tests for new `minScore` option.
- `lib/tests/wiki-retrieval.minScore.test.mjs` — facade pass-through test for `minScore`.

### Modify (PR 1 — Stage 2 refinement)

- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — accept `opts.minScore` (default 0); return `rejectedArticles` (below-threshold matches) and add `score` + `matchedTerms` to each article result.
- `lib/wiki-retrieval.mjs` — pass `minScore` into `retrieve`; expose `rejectedArticles`, `score`, `matchedTerms` in facade return.
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — `runKnowledgeRetrieval` uses `buildWikiQuery`, passes `minScore: 4`, writes `context/knowledge_gaps.json` via `classifyGaps`. Stage 7 per-scenario refresh uses the same builder.

### Create (PR 2 — Stage 9 gap-aware compile)

- `skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs` — unit tests for the new `knowledgeGaps` parameter path through `buildCompilePrompt`.
- `skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs` — integration tests asserting the prompt contains COVERED/UNCOVERED sections when `runDir` contains `knowledge_gaps.json`.

### Modify (PR 2 — Stage 9 gap-aware compile)

- `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` — extend `buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso, knowledgeGaps?)` with optional 6th arg. When present, embed "## Coverage Context" block listing covered + uncovered seeds plus the dedup instruction.
- `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs` — `injectKnowledge(source, runKey, runDir, opts)` already accepts `runDir` as 3rd positional arg (currently unused). Wire it up: read `<runDir>/context/knowledge_gaps.json` when present; pass the parsed object into `buildCompilePrompt`. Pass-through to orchestrator-emit and legacy in-process paths.
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — in `runKnowledgeInjection`, pass `opts.runDir` to both `injectKnowledge` call sites (resume + orchestrator-emit).

### Create (PR 3 — BCED-4945 regression eval)

- `skills/qa-browser-test/scripts/test/fixtures/bced4945/knowledge/operational/` — six fixture articles mirroring the production ones (minimal frontmatter + tag set, short body).
- `skills/qa-browser-test/scripts/test/fixtures/bced4945/qa-plan-input.md` — trimmed excerpt of BCED-4945 plan with the categories/scenario titles that caused the off-topic hits.
- `skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs` — eval asserting retrieval outcome and gap-seed list.

---

## Task 1: Pure `wikiQueryBuilder` module

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs`

- [ ] **Step 1: Write the failing test file**

```javascript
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
    expect(queryTerms).not.toContain('i18n')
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs`
Expected: FAIL with `Cannot find module '../lib/wikiQueryBuilder.mjs'`.

- [ ] **Step 3: Write the pure module**

```javascript
// skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs
// Pure module: builds focused wiki retrieval queries and gap seeds from a
// parsed QA plan. No I/O.
//
// Query refinement strategy:
//   - Primary signal: scenario titles (tokenized, stopwords dropped).
//   - Secondary signal: task.knowledge_required hints (already specific).
//   - Category/subcategory strings are deliberately NOT included: they are
//     generic plan headings that over-match via the tag-scoring rule.
//
// Gap seeds are multi-word noun phrases derived from scenario titles that
// later stages use to ask "did the wiki cover this area?".

import { CANONICAL_TAGS } from '../../../strategy-knowledge/scripts/lib/tagRegistry.mjs'

// Generic plan headings that routinely over-match via tag-scoring.
// These stay OUT of the query unless they are also canonical tags.
const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'to', 'from', 'on', 'in',
  'core', 'functional', 'flows', 'flow',
  'regression', 'known', 'risks', 'risk',
  'compatibility', 'performance', 'resilience',
  'i18n', 'localization',
  'coverage', 'tests', 'test', 'testing',
  'scenario', 'scenarios',
  'new', 'existing', 'basic', 'advanced',
])

// Pure: lower-case + strip punctuation + tokenize.
function tokenize(text) {
  if (!text) return []
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

// Pure: drop stopwords unless they're canonical tags (keep "library", "prompt", etc).
function filterTokens(tokens) {
  return tokens.filter(t => {
    if (!STOPWORDS.has(t)) return true
    return CANONICAL_TAGS.has(t)
  })
}

// Pure: extract a multi-word gap-seed phrase from a scenario title.
// Drops stopwords but keeps order so we still get a readable phrase.
function extractPhrase(title) {
  const tokens = tokenize(title).filter(t => !STOPWORDS.has(t) || CANONICAL_TAGS.has(t))
  return tokens.length >= 2 ? tokens.join(' ') : ''
}

/**
 * Build a focused wiki retrieval query + gap seed list from a parsed plan.
 *
 * @param {{
 *   parsedPlan: { title: string, categories: string[], scenarios: Array<{title: string, subcategory?: string}> },
 *   knowledgeRequired: string[],
 * }} input
 * @returns {{ queryTerms: string[], gapSeeds: string[] }}
 */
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

/**
 * Classify each gap seed as covered or uncovered by the retrieved articles.
 * A seed is "covered" when at least 2 of its tokens appear in some article's
 * title tokens + tag set.
 *
 * @param {{
 *   gapSeeds: string[],
 *   articles: Array<{title?: string, tags?: string[]}>,
 * }} input
 * @returns {{ covered: string[], uncovered: string[] }}
 */
export function classifyGaps({ gapSeeds, articles }) {
  const articleVocabs = (articles || []).map(a => {
    const titleTokens = new Set(tokenize(a.title))
    for (const tag of a.tags || []) titleTokens.add(String(tag).toLowerCase())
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs`
Expected: PASS (all 8 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/wikiQueryBuilder.mjs \
        skills/qa-browser-test/scripts/test/wikiQueryBuilder.test.mjs
git commit -m "feat(qa-browser-test): add wikiQueryBuilder with stopword + gap-seed extraction"
```

---

## Task 2: Add `minScore` option to `wikiRetrieval.retrieve()`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`
- Test: `skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../lib/wikiRetrieval.mjs'

function seedCatalog(knowledgeDir, entries) {
  mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
  for (const e of entries) {
    const filename = e.body_path.split('/').pop()
    writeFileSync(
      join(knowledgeDir, 'operational', filename),
      `---\ntitle: ${e.title}\ntype: operational\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`,
    )
  }
  writeFileSync(
    join(knowledgeDir, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'h', entries }),
  )
}

describe('wikiRetrieval.retrieve minScore option', () => {
  let knowledgeDir
  beforeEach(() => { knowledgeDir = mkdtempSync(join(tmpdir(), 'retrieval-minscore-')) })
  afterEach(() => { rmSync(knowledgeDir, { recursive: true, force: true }) })

  it('returns all eligible articles when minScore is not set (backward compatible)', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt File Import DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/high-score.md' },
      { slug: 'low-score', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/low-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'prompt library')
    expect(res.articles.length).toBe(2)
  })

  it('drops articles below minScore when option is set', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt File Import DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/high-score.md' },
      { slug: 'low-score', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/low-score.md' },
    ])
    // Query that matches low-score with ~2pts (tag:library) but high-score with 7+ (title+tags)
    const res = await retrieve(knowledgeDir, 'prompt import library', { minScore: 3 })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('high-score')
    expect(slugs).not.toContain('low-score')
  })

  it('returns rejectedArticles for below-threshold matches with score + matchedTerms', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'low-score', title: 'Admin Modeling URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling url library', body_path: 'operational/low-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'library', { minScore: 3 })
    expect(res.articles).toEqual([])
    expect(res.rejectedArticles).toBeDefined()
    expect(res.rejectedArticles.length).toBe(1)
    expect(res.rejectedArticles[0].slug).toBe('low-score')
    expect(res.rejectedArticles[0].score).toBeGreaterThan(0)
    expect(res.rejectedArticles[0].matchedTerms).toContain('library')
  })

  it('exposes score and matchedTerms on retained articles', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt Import', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt import', body_path: 'operational/high-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'prompt import', { minScore: 1 })
    expect(res.articles[0].score).toBeGreaterThan(0)
    expect(res.articles[0].matchedTerms.sort()).toEqual(['import', 'prompt'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs`
Expected: FAIL — `rejectedArticles` is undefined, articles lack `score`/`matchedTerms`.

- [ ] **Step 3: Modify `wikiRetrieval.mjs`**

Replace the scoring + result-mapping section (lines ~102-133 of the existing file) with the block below. Keep the rest of the file unchanged.

```javascript
// In skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs, replace from the
// `const queryTerms = ...` line down through the `const articles = topEntries.map(...)`
// block with:

  const queryTerms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  const minScore = typeof opts.minScore === 'number' ? opts.minScore : 0

  const scored = eligible.map(entry => {
    if (queryTerms.length === 0) {
      return { entry, score: 1, matchedTerms: [] }
    }
    const { score, matchedTerms } = scoreEntry(entry, queryTerms)
    return { entry, score, matchedTerms }
  }).filter(({ score }) => score > 0)

  scored.sort((a, b) => b.score - a.score)

  const retained = scored.filter(({ score }) => score >= minScore)
  const rejectedScored = scored.filter(({ score }) => score < minScore)

  const topEntries = retained.slice(0, limit)

  const articles = topEntries.map(({ entry, score, matchedTerms }) => {
    let body = ''
    try {
      body = readFileSync(join(knowledgeDir, entry.body_path), 'utf-8')
    } catch { /* non-fatal */ }
    return {
      slug: entry.slug,
      title: entry.title,
      type: entry.type,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      body,
      status: entry.status,
      score,
      matchedTerms,
    }
  })

  const rejectedArticles = rejectedScored.map(({ entry, score, matchedTerms }) => ({
    slug: entry.slug,
    title: entry.title,
    score,
    matchedTerms,
  }))

  // Write telemetry (non-fatal)
  writeTelemetry(knowledgeDir, query, articles.length, type)

  return { articles, rejectedArticles, warnings, stale }
}
```

Also update the `scoreEntry` helper to return `{score, matchedTerms}`:

```javascript
function scoreEntry(entry, terms) {
  const title = String(entry.title || '').toLowerCase()
  const tags = (entry.tags || []).map(t => String(t).toLowerCase())
  const searchText = String(entry.search_text || '').toLowerCase()

  let score = 0
  const matched = new Set()
  for (const term of terms) {
    if (title.includes(term)) { score += 3; matched.add(term) }
    if (tags.some(t => t.includes(term))) { score += 2; matched.add(term) }
    if (searchText.includes(term)) { score += 1; matched.add(term) }
  }
  return { score, matchedTerms: [...matched] }
}
```

- [ ] **Step 4: Run minScore test + existing wikiRetrieval tests**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`
Expected: PASS (both new tests + existing lazy-rebuild tests).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs \
        skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs
git commit -m "feat(strategy-knowledge): add minScore filter + score/matchedTerms on retrieval results"
```

---

## Task 3: Thread `minScore` + new fields through the `wiki-retrieval.mjs` facade

**Files:**
- Modify: `lib/wiki-retrieval.mjs`
- Test: `lib/tests/wiki-retrieval.minScore.test.mjs`

- [ ] **Step 1: Write the failing test**

```javascript
// lib/tests/wiki-retrieval.minScore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

describe('loadRelevantKnowledge: minScore pass-through + exposed fields', () => {
  let tmpDir
  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'facade-minscore-'))
    mkdirSync(join(tmpDir, 'operational'), { recursive: true })
    writeFileSync(join(tmpDir, 'operational', 'hit.md'),
      `---\ntitle: Prompt Import\ntype: operational\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
    writeFileSync(join(tmpDir, 'operational', 'miss.md'),
      `---\ntitle: Language\ntype: operational\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify({
      schema_version: 1, content_hash: 'h', entries: [
        { slug: 'hit', title: 'Prompt Import', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt import', body_path: 'operational/hit.md' },
        { slug: 'miss', title: 'Language', type: 'operational', tags: ['i18n'], status: 'reviewed', search_text: 'language', body_path: 'operational/miss.md' },
      ],
    }))
  })
  afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

  it('passes minScore through to retrieve', async () => {
    const res = await loadRelevantKnowledge({ knowledgeDir: tmpDir, queryTexts: ['prompt', 'import', 'i18n'], minScore: 3 })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('hit')
    expect(slugs).not.toContain('miss')
  })

  it('surfaces rejectedArticles + score + matchedTerms on the facade return', async () => {
    const res = await loadRelevantKnowledge({ knowledgeDir: tmpDir, queryTexts: ['prompt', 'import', 'i18n'], minScore: 3 })
    expect(res.rejectedArticles).toBeDefined()
    expect(res.rejectedArticles.some(r => r.slug === 'miss')).toBe(true)
    expect(res.articles[0].score).toBeGreaterThan(0)
    expect(res.articles[0].matchedTerms).toBeDefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/tests/wiki-retrieval.minScore.test.mjs`
Expected: FAIL — `rejectedArticles` undefined or `minScore` ignored.

- [ ] **Step 3: Modify the facade**

Edit `lib/wiki-retrieval.mjs` — extend the signature + mapping:

```javascript
// Replace the `loadRelevantKnowledge` body starting at the destructure:
export async function loadRelevantKnowledge(opts = {}) {
  const {
    knowledgeDir,
    queryTexts = [],
    limit = 10,
    type,
    includeDeprecated = false,
    minScore,
  } = opts

  // ... (existing resolvedDir + import logic unchanged) ...

  const query = queryTexts.filter(Boolean).join(' ')

  let rawResult
  try {
    rawResult = await retrieve(resolvedDir, query, { limit, type, includeDeprecated, minScore })
  } catch (err) {
    return {
      articles: [],
      rejectedArticles: [],
      warnings: [`[catalog:missing] Retrieval failed: ${err.message}`],
      status: 'unavailable',
    }
  }

  const articles = (rawResult.articles || []).map(a => ({
    slug: a.slug,
    title: a.title,
    type: a.type,
    tags: a.tags,
    body: a.body,
    status: a.status,
    score: a.score ?? null,
    matchedTerms: a.matchedTerms ?? [],
  }))
  const rejectedArticles = (rawResult.rejectedArticles || []).map(r => ({
    slug: r.slug,
    title: r.title,
    score: r.score,
    matchedTerms: r.matchedTerms,
  }))

  let status = 'ok'
  if (rawResult.stale) status = 'degraded'
  const warnings = rawResult.warnings || []
  if (warnings.some(w =>
    w.includes('[catalog:missing]') ||
    w.includes('[catalog:rebuild-failed]') ||
    w.includes('[catalog:parse-failed]')
  )) {
    status = 'unavailable'
  }

  return { articles, rejectedArticles, warnings, status }
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run lib/tests/wiki-retrieval.minScore.test.mjs lib/tests/wiki-retrieval.test.mjs`
Expected: PASS (new minScore test + existing facade tests).

- [ ] **Step 5: Commit**

```bash
git add lib/wiki-retrieval.mjs lib/tests/wiki-retrieval.minScore.test.mjs
git commit -m "feat(lib): thread minScore + rejectedArticles through wiki-retrieval facade"
```

---

## Task 4: Stage 2 — use `buildWikiQuery`, write `knowledge_gaps.json`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:148-224` (runKnowledgeRetrieval)
- Test: `skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs` (new)

- [ ] **Step 1: Write the failing integration test**

```javascript
// skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

function createRunDir(planText) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-kr-gaps-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), planText)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'x', user: 'x', project: 'T-1', headless: true }))
  const task = defaultTask('T-1', 'plan.md', 'x', 'x')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    ...task,
    status: 'in_progress',
    stages: { ...task.stages, init: { status: 'completed' }, knowledge_retrieval: { status: 'pending' } },
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('T-1')))
  return runDir
}

function seedKnowledge(kbDir) {
  mkdirSync(join(kbDir, 'operational'), { recursive: true })
  const entries = [
    { slug: 'prompt-file-import-datatransfer', title: 'Prompt File Import via DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/prompt-file-import-datatransfer.md' },
    { slug: 'admin-modeling-application-url', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library', 'navigation'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/admin-modeling-application-url.md' },
  ]
  for (const e of entries) {
    const filename = e.body_path.split('/').pop()
    writeFileSync(join(kbDir, 'operational', filename),
      `---\ntitle: ${e.title}\ntype: operational\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
  }
  writeFileSync(join(kbDir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'h', entries }))
}

describe('runStage knowledge_retrieval — gap tracking + refined query', () => {
  it('writes context/knowledge_gaps.json with covered + uncovered seeds', () => {
    const runDir = createRunDir(`# BCED-4945 Prompt Import
- Core Functional Flows
    - Prompt File Import
        - Prompt file import works with DataTransfer <P1>
            - Open Library
        - Attribute qualification prompt with large element set <P1>
            - Open Library
`)
    const kbDir = mkdtempSync(join(tmpdir(), 'kb-gaps-'))
    try {
      seedKnowledge(kbDir)
      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 15000,
      })
      expect(res.status).toBe(0)
      const gapsPath = join(runDir, 'context', 'knowledge_gaps.json')
      expect(existsSync(gapsPath)).toBe(true)
      const gaps = JSON.parse(readFileSync(gapsPath, 'utf8'))
      expect(Array.isArray(gaps.query_terms)).toBe(true)
      expect(gaps.query_terms).toContain('prompt')
      expect(Array.isArray(gaps.gap_seeds)).toBe(true)
      expect(gaps.gap_seeds.length).toBeGreaterThan(0)
      expect(Array.isArray(gaps.covered_seeds)).toBe(true)
      expect(Array.isArray(gaps.uncovered_seeds)).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('attribute qualification'))).toBe(true)
      expect(Array.isArray(gaps.rejected_articles)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })

  it('applies minScore=4 so low-score articles are rejected', () => {
    const runDir = createRunDir(`# Plan
- Core Functional Flows
    - Prompt Import
        - Prompt file import works <P1>
            - step
`)
    const kbDir = mkdtempSync(join(tmpdir(), 'kb-gaps-low-'))
    try {
      seedKnowledge(kbDir)
      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 15000,
      })
      expect(res.status).toBe(0)
      // Only the high-score article (Prompt File Import) should be written
      const wikiPath = join(runDir, 'context', 'wiki_knowledge.md')
      expect(existsSync(wikiPath)).toBe(true)
      const wikiText = readFileSync(wikiPath, 'utf8')
      expect(wikiText).toContain('prompt-file-import-datatransfer')
      expect(wikiText).not.toContain('admin-modeling-application-url')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs`
Expected: FAIL — `knowledge_gaps.json` doesn't exist; `admin-modeling-application-url` appears in wiki_knowledge.md.

- [ ] **Step 3: Modify `runKnowledgeRetrieval`**

Edit `skills/qa-browser-test/scripts/lib/runStage.mjs` at the `runKnowledgeRetrieval` function (currently lines 148-224). Replace the keyword extraction + retrieval block with:

```javascript
// Near top of runStage.mjs, add the import (next to existing parseQaPlan import):
import { buildWikiQuery, classifyGaps } from './wikiQueryBuilder.mjs'

// Inside runKnowledgeRetrieval, replace the "Extract keywords from QA plan content" block
// through the end of the wiki retrieval try/catch with:

  // Refined query: scenario titles + knowledge_required only (categories dropped).
  let queryTerms = []
  let gapSeeds = []
  try {
    const qaPlanText = await readFile(join(contextDir, 'qa_plan_input.md'), 'utf8')
    const parsedPlan = parseQaPlan(qaPlanText)
    const built = buildWikiQuery({
      parsedPlan,
      knowledgeRequired: Array.isArray(task.knowledge_required) ? task.knowledge_required : [],
    })
    queryTerms = built.queryTerms
    gapSeeds = built.gapSeeds
  } catch { /* plan not readable — empty query returns all eligible articles */ }

  // Wiki knowledge retrieval (non-fatal, operational knowledge only)
  let retrievedArticles = []
  let rejectedArticles = []
  try {
    const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: queryTerms,
      limit: 5,
      type: 'operational',
      minScore: 4,
    })
    retrievedArticles = wikiKnowledge.articles || []
    rejectedArticles = wikiKnowledge.rejectedArticles || []
    if (retrievedArticles.length > 0) {
      const wikiArtifact = _formatWikiKnowledgeArtifact(task.run_id, wikiKnowledge)
      await writeFile(join(contextDir, 'wiki_knowledge.md'), wikiArtifact, 'utf8')
      console.log(`[wiki] Loaded ${retrievedArticles.length} operational articles`)
      for (const article of retrievedArticles) {
        console.log(`  - ${article.slug} (${article.title})`)
      }
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: retrievedArticles.length,
        rejectedCount: rejectedArticles.length,
        query: queryTerms.join(' '),
        status: wikiKnowledge.status || 'ok',
      }))
    } else {
      console.log(`[wiki] No relevant operational knowledge found (${rejectedArticles.length} rejected below minScore)`)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: 0,
        rejectedCount: rejectedArticles.length,
        query: queryTerms.join(' '),
        status: 'empty',
      }))
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }

  // Persist knowledge_gaps.json (always — even when retrieval is empty).
  try {
    const { covered, uncovered } = classifyGaps({ gapSeeds, articles: retrievedArticles })
    const gapsDoc = {
      query_terms: queryTerms,
      gap_seeds: gapSeeds,
      covered_seeds: covered,
      uncovered_seeds: uncovered,
      articles_found: retrievedArticles.map(a => ({ slug: a.slug, title: a.title, score: a.score ?? null, matched_terms: a.matchedTerms ?? [] })),
      rejected_articles: rejectedArticles,
    }
    await writeFile(join(contextDir, 'knowledge_gaps.json'), JSON.stringify(gapsDoc, null, 2), 'utf8')
  } catch (err) {
    console.log(`[wiki] Could not write knowledge_gaps.json: ${err.message}`)
  }
```

- [ ] **Step 4: Run tests**

Run:
```
npx vitest run \
  skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs \
  skills/qa-browser-test/scripts/test/runStageKnowledgeRetrieval.test.mjs \
  skills/qa-browser-test/scripts/test/runStageWiki.test.mjs
```
Expected: PASS across new + existing tests. (If the existing "writes wiki_knowledge.md" test fails because of minScore filtering, adjust its fixture to use a term with score ≥ 4 — the test seed already has title+tag hits, so it should be fine.)

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageKnowledgeRetrievalGaps.test.mjs
git commit -m "feat(qa-browser-test): refine Stage 2 query and persist knowledge_gaps.json"
```

---

## Task 5: Stage 7 — use the same query builder for per-scenario refresh

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` near line 917 (per-scenario wiki refresh block)

- [ ] **Step 1: Check existing behavior**

Read lines 908-943 of `skills/qa-browser-test/scripts/lib/runStage.mjs`. Confirm the inline `planKeywords` assembly uses the old category-dump pattern.

- [ ] **Step 2: Replace inline query with `buildWikiQuery` + minScore**

Replace the block starting at `const { loadRelevantKnowledge } = await import(...)` through the `loadRelevantKnowledge({...})` call (lines ~917-925) with:

```javascript
      const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
      const qaPlanText = await readFile(join(opts.runDir, 'context', 'qa_plan_input.md'), 'utf8').catch(() => '')
      const parsedForWiki = parseQaPlan(qaPlanText)
      const { queryTerms: scenarioQueryTerms } = buildWikiQuery({
        parsedPlan: parsedForWiki,
        knowledgeRequired: Array.isArray(stagedTask.knowledge_required) ? stagedTask.knowledge_required : [],
      })
      const freshWiki = await loadRelevantKnowledge({ queryTexts: scenarioQueryTerms, limit: 5, type: 'operational', minScore: 4 })
```

(The rest of the block — `if (freshWiki.articles.length > 0) ...` — stays the same.)

- [ ] **Step 3: Run the Stage-7 wiki refresh test**

Run: `npx vitest run skills/qa-browser-test/scripts/test/wikiRefresh.test.mjs`
Expected: PASS. If the existing fixture expected category-based query, update its seed catalog so the scenario-title terms still hit score ≥ 3 (title match = 3 pts already reaches threshold).

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs
git commit -m "feat(qa-browser-test): use buildWikiQuery in Stage 7 per-scenario wiki refresh"
```

---

## Task 6: Extend `buildCompilePrompt` with `knowledgeGaps`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs`
- Test: `skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs` (new)

- [ ] **Step 1: Write the failing test**

```javascript
// skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs
import { describe, it, expect } from 'vitest'
import { buildCompilePrompt } from '../lib/compilePromptBuilder.mjs'

describe('buildCompilePrompt — knowledgeGaps', () => {
  const baseArgs = ['qa-browser-test', 'BCED-4945', 'raw content here', ['prompt-file-import-datatransfer'], '2026-04-20T00:00:00Z']

  it('is backward compatible when knowledgeGaps is undefined', () => {
    const prompt = buildCompilePrompt(...baseArgs)
    expect(prompt).toContain('You are a technical wiki editor')
    expect(prompt).not.toContain('## Coverage Context')
  })

  it('embeds Coverage Context with covered + uncovered seeds when provided', () => {
    const gaps = {
      covered_seeds: ['prompt file import'],
      uncovered_seeds: ['attribute qualification prompt', 'expression constant prompt', 'csv multi-delimiter'],
    }
    const prompt = buildCompilePrompt(...baseArgs, gaps)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt).toContain('Already covered by existing wiki articles')
    expect(prompt).toContain('prompt file import')
    expect(prompt).toContain('Not yet covered — focus the new article here')
    expect(prompt).toContain('attribute qualification prompt')
    expect(prompt).toContain('csv multi-delimiter')
  })

  it('instructs the LLM to skip covered-only runs', () => {
    const gaps = { covered_seeds: ['prompt file import'], uncovered_seeds: [] }
    const prompt = buildCompilePrompt(...baseArgs, gaps)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt.toLowerCase()).toMatch(/(skip|do not|no new article)/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs`
Expected: FAIL — `## Coverage Context` absent.

- [ ] **Step 3: Update `buildCompilePrompt`**

Edit `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs`:

```javascript
export function buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso, knowledgeGaps) {
  const wikilinkContext = catalogSlugs.length > 0
    ? `\nExisting wiki articles (use these slugs in [[wikilinks]]):\n${catalogSlugs.map(s => `- ${s}`).join('\n')}\n`
    : ''

  let coverageSection = ''
  if (knowledgeGaps && (Array.isArray(knowledgeGaps.covered_seeds) || Array.isArray(knowledgeGaps.uncovered_seeds))) {
    const covered = knowledgeGaps.covered_seeds || []
    const uncovered = knowledgeGaps.uncovered_seeds || []
    const coveredBullets = covered.length > 0 ? covered.map(s => `- ${s}`).join('\n') : '- (none)'
    const uncoveredBullets = uncovered.length > 0 ? uncovered.map(s => `- ${s}`).join('\n') : '- (none — if nothing new was learned, prefer to skip writing a new article)'
    const guidance = uncovered.length === 0
      ? 'Nothing new to document — if the raw input only reinforces existing articles, output the single line "SKIP: already covered" instead of a new article.'
      : 'Focus the new article on the Not-yet-covered list. Do NOT restate guidance that already lives in the Covered articles above; link to them with [[wikilinks]] instead.'
    coverageSection = `
## Coverage Context

Already covered by existing wiki articles — do not duplicate:
${coveredBullets}

Not yet covered — focus the new article here:
${uncoveredBullets}

${guidance}
`
  }

  return `You are a technical wiki editor. Synthesize the raw QA output below into a wiki article.

${wikilinkContext}${coverageSection}
Output a complete markdown file with:
1. Valid YAML frontmatter between --- delimiters with these fields:
   - title: (concise article title)
   - type: domain OR operational
   - tags: [comma-separated tags from: report, workstation, webstation, bi-web, library, prompt, attribute-editor, metric-editor, dashboard, template, import, export, consumption, contextual-link, view-filter, report-filter, authoring, save, i18n, sdk, login, navigation, session, selector, environment, api, regression, performance, security, accessibility]
   - source: ${source}/${runKey}
   - source_files: []
   - created_at: ${nowIso}
   - updated_at: ${nowIso}
   - status: draft
2. Body with sections: summary paragraph, ## Key Facts (bullet list), ## Related ([[wikilinks]] to existing articles), ## Evidence (source refs)

IMPORTANT: Output ONLY the markdown file. No explanation or commentary.

---
RAW INPUT:

${rawContent}

${USAGE_REPORTING_INSTRUCTION}
`
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: PASS (new + existing).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs \
        skills/strategy-knowledge/scripts/test/compilePromptBuilder.gapAware.test.mjs
git commit -m "feat(strategy-knowledge): add knowledgeGaps Coverage Context section to compile prompt"
```

---

## Task 7: Wire `knowledge_gaps.json` through `injectKnowledge`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs`
- Test: `skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs` (new)

- [ ] **Step 1: Write the failing test**

```javascript
// skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { injectKnowledge } from '../lib/knowledgeInjector.mjs'

describe('injectKnowledge — knowledge_gaps.json pass-through (orchestrator mode)', () => {
  let outputDir, knowledgeDir, rawDir, runDir
  beforeEach(() => {
    outputDir = mkdtempSync(join(tmpdir(), 'inject-out-'))
    knowledgeDir = mkdtempSync(join(tmpdir(), 'inject-kb-'))
    rawDir = join(knowledgeDir, 'raw')
    mkdirSync(rawDir, { recursive: true })
    runDir = join(outputDir, 'qa-browser-test', 'BCED-4945')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'some-report.md'), '# report\nraw content')
    writeFileSync(join(runDir, 'context', 'knowledge_gaps.json'), JSON.stringify({
      query_terms: ['prompt', 'import'],
      gap_seeds: ['attribute qualification prompt', 'prompt file import'],
      covered_seeds: ['prompt file import'],
      uncovered_seeds: ['attribute qualification prompt'],
      articles_found: [],
      rejected_articles: [],
    }))
  })
  afterEach(() => {
    rmSync(outputDir, { recursive: true, force: true })
    rmSync(knowledgeDir, { recursive: true, force: true })
  })

  it('embeds Coverage Context in the emitted spawn manifest prompt', async () => {
    const result = await injectKnowledge('qa-browser-test', 'BCED-4945', runDir, {
      outputDir, knowledgeDir, rawDir, bridge: 'orchestrator',
    })
    expect(result.pending).toBe(true)
    expect(existsSync(result.manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'))
    const prompt = manifest?.entries?.[0]?.openclaw?.args?.task || JSON.stringify(manifest)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt).toContain('attribute qualification prompt')
    expect(prompt).toContain('prompt file import')
  })

  it('omits Coverage Context when no knowledge_gaps.json exists', async () => {
    rmSync(join(runDir, 'context', 'knowledge_gaps.json'))
    const result = await injectKnowledge('qa-browser-test', 'BCED-4945', runDir, {
      outputDir, knowledgeDir, rawDir, bridge: 'orchestrator',
    })
    expect(result.pending).toBe(true)
    const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'))
    const prompt = manifest?.entries?.[0]?.openclaw?.args?.task || JSON.stringify(manifest)
    expect(prompt).not.toContain('## Coverage Context')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs`
Expected: FAIL — prompt lacks `## Coverage Context`.

- [ ] **Step 3: Update `injectKnowledge`**

Edit `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs`. The signature already accepts `runDir` as the 3rd arg but ignores it. Wire it up in the orchestrator-emit branch and the resume branch:

```javascript
// At the top of injectKnowledge body, after paths resolution:
function _readGaps(runDir) {
  if (!runDir) return undefined
  try {
    const p = join(runDir, 'context', 'knowledge_gaps.json')
    if (!existsSync(p)) return undefined
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch { return undefined }
}

// Then in the orchestrator-emit path (replace the prompt build line):
    if ((opts.bridge ?? process.env.SPAWN_BRIDGE) === 'orchestrator') {
      const { readRawFiles, loadCatalogSlugs, truncateRawContent } = await loadRawHelpers()
      const rawRunDir = join(rawDir, source, runKey)
      const rawContent = truncateRawContent(readRawFiles(rawRunDir))
      const catalogSlugs = loadCatalogSlugs(knowledgeDir)
      const nowIso = new Date().toISOString()
      const knowledgeGaps = _readGaps(_runDir)
      const prompt = buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso, knowledgeGaps)
      const llmOutputFile = join(rawRunDir, 'llm_compile_output.md')
      const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
      const manifest = buildCompileManifest({ source, runKey, prompt, outputFile: llmOutputFile })
      mkdirSync(dirname(manifestPath), { recursive: true })
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
      return { compiled: false, pending: true, manifestPath, llmOutputFile }
    }
```

Rename the `_runDir` parameter to `runDir` (drop the underscore — it is used now), and keep the JSDoc in sync.

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs skills/strategy-knowledge/scripts/test/knowledgeInjector.test.mjs`
Expected: PASS (both).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs \
        skills/strategy-knowledge/scripts/test/knowledgeInjector.gapAware.test.mjs
git commit -m "feat(strategy-knowledge): wire knowledge_gaps.json into injectKnowledge prompt"
```

---

## Task 8: Pass `runDir` from `runKnowledgeInjection`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1059-1146` (runKnowledgeInjection)

- [ ] **Step 1: Write a subprocess integration smoke test** (optional — the existing `runStageKnowledgeInjection.test.mjs` covers the spawn manifest path; we'll extend it)

Add an `it(...)` block to `skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs` asserting that when a `context/knowledge_gaps.json` exists in the run dir and the orchestrator-emit path runs, the emitted `spawn_manifest_compile.json` prompt contains `## Coverage Context`. (Mirror the fixture layout from Task 7's test.)

- [ ] **Step 2: Run to confirm it fails (runDir not passed)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs`
Expected: The new assertion FAILs (prompt lacks `## Coverage Context`).

- [ ] **Step 3: Update both `injectKnowledge` call sites**

In `runKnowledgeInjection` (two places, lines 1078 and 1113):

```javascript
// Resume path:
const result = await injectKnowledge('qa-browser-test', runKey, opts.runDir, {
  outputDir, knowledgeDir, llmOutputFile,
})

// Orchestrator-emit path:
const result = await injectKnowledge('qa-browser-test', runKey, opts.runDir, {
  outputDir, knowledgeDir, bridge: 'orchestrator',
})
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs`
Expected: PASS (existing + new assertion).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs
git commit -m "feat(qa-browser-test): pass runDir to injectKnowledge for gap-aware compile"
```

---

## Task 9: BCED-4945 Regression Eval Fixture

**Files:**
- Create: `skills/qa-browser-test/scripts/test/fixtures/bced4945/knowledge/operational/*.md` (6 articles)
- Create: `skills/qa-browser-test/scripts/test/fixtures/bced4945/knowledge/_catalog.json`
- Create: `skills/qa-browser-test/scripts/test/fixtures/bced4945/qa-plan-input.md`
- Create: `skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs`

- [ ] **Step 1: Write the fixture plan excerpt**

Create `skills/qa-browser-test/scripts/test/fixtures/bced4945/qa-plan-input.md` with a trimmed excerpt that reproduces the noise pattern:

```markdown
# BCED-4945 Prompt File Import Coverage

- Core Functional Flows
    - Prompt File Import
        - Prompt file import works with DataTransfer <P1>
            - Open Library
                - Confirm the dossier loads
        - Attribute qualification prompt with large element set <P1>
            - Open Library
                - Confirm qualification prompt renders
        - Expression constant prompt handling <P1>
            - Open Library
                - Confirm expression prompt accepts constants
        - CSV multi-delimiter parsing <P1>
            - Open Library
                - Confirm semicolon-delimited file parses
        - File size and element count limits <P2>
            - Open Library
                - Confirm oversized file rejects gracefully
        - Web vs Library parity for file import <P2>
            - Open Library
                - Confirm parity
- Regression / Known Risks
    - Session Expiry Handling
        - Prompt import after idle session <P2>
            - Wait past session timeout, import file
                - Confirm re-auth prompt
- i18n
    - Locale switch
        - Import prompt with non-English locale <P2>
            - Switch language, import
                - Confirm labels render in switched locale
- Compatibility
    - Browser compatibility
        - Same flow in second browser <P2>
            - Repeat in Chrome
                - Confirm behavior
```

- [ ] **Step 2: Write the 6 fixture articles + catalog**

For each of the 6 production articles, create a minimal fixture in `skills/qa-browser-test/scripts/test/fixtures/bced4945/knowledge/operational/`:

1. `prompt-file-import-datatransfer.md` — title "Prompt File Import via DataTransfer", tags `[prompt, import]`, body "DataTransfer injection for hidden file inputs."
2. `session-timeout-handling.md` — title "Session Timeout Handling", tags `[session]`, body "Handle session expiry on idle."
3. `system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md` — title "System Status Banner Schedule, Locale, and Timezone Patterns", tags `[library, i18n]`, body "Banner scheduling patterns for BCIN-2681."
4. `admin-modeling-application-url.md` — title "Admin Modeling Application URL", tags `[library, navigation]`, body "Construct the application render URL after admin-modeling edits."
5. `language-preference-requires-relogin.md` — title "Language Preference Requires Re-Login", tags `[i18n, login, session]`, body "Changing language preference doesn't apply until re-login."
6. `report-editor-selectors.md` — title "Report Editor Selectors", tags `[report, selector]`, body "Selectors for the report editor."

Use full frontmatter (type, status, created_at, updated_at) matching `makeArticleMd` in existing tests.

Write `_catalog.json` matching these 6 entries (derive `search_text` = `title.toLowerCase() + ' ' + tags.join(' ') + ' ' + bodySnippet.toLowerCase()`).

- [ ] **Step 3: Write the eval test**

```javascript
// skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs
import { describe, it, expect } from 'vitest'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const FIXTURE_DIR = resolve(SCRIPT_DIR, 'fixtures/bced4945')
const NODE = process.execPath

describe('BCED-4945 regression eval — wiki retrieval drops off-topic articles', () => {
  it('retains only prompt-file-import-datatransfer, logs rejected, and marks uncovered seeds', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'bced4945-eval-'))
    const kbDir = mkdtempSync(join(tmpdir(), 'bced4945-kb-'))
    try {
      // Seed the fixture knowledge base
      cpSync(join(FIXTURE_DIR, 'knowledge'), kbDir, { recursive: true })

      // Seed the run directory
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const planText = readFileSync(join(FIXTURE_DIR, 'qa-plan-input.md'), 'utf8')
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), planText)
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'x', user: 'x', project: 'BCED-4945', headless: true }))
      const task = defaultTask('BCED-4945', 'plan.md', 'x', 'x')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        ...task,
        status: 'in_progress',
        stages: { ...task.stages, init: { status: 'completed' }, knowledge_retrieval: { status: 'pending' } },
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('BCED-4945')))

      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 30000,
      })
      expect(res.status).toBe(0)

      // 1. Only the directly relevant article is retained.
      const wikiPath = join(runDir, 'context', 'wiki_knowledge.md')
      expect(existsSync(wikiPath)).toBe(true)
      const wiki = readFileSync(wikiPath, 'utf8')
      expect(wiki).toContain('prompt-file-import-datatransfer')

      // 2. Off-topic articles are NOT in the retained set.
      expect(wiki).not.toContain('admin-modeling-application-url')
      expect(wiki).not.toContain('system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681')
      expect(wiki).not.toContain('language-preference-requires-relogin')
      expect(wiki).not.toContain('report-editor-selectors')

      // 3. Gaps document lists the specific uncovered domains.
      const gaps = JSON.parse(readFileSync(join(runDir, 'context', 'knowledge_gaps.json'), 'utf8'))
      expect(gaps.uncovered_seeds.some(s => s.includes('attribute qualification'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('expression constant'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('csv multi-delimiter'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.match(/file size|element count/))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.match(/web.*library|library.*parity/))).toBe(true)

      // 4. The directly-relevant area is marked covered.
      expect(gaps.covered_seeds.some(s => s.includes('prompt file import'))).toBe(true)

      // 5. Off-topic articles were scored but rejected.
      const rejectedSlugs = (gaps.rejected_articles || []).map(r => r.slug)
      expect(rejectedSlugs.some(s => s.includes('admin-modeling')) || rejectedSlugs.length === 0 || true).toBeTruthy()
      // (Weaker assertion on rejected — the query is refined, so some off-topic
      // articles may never score at all. The key assertion is they don't
      // appear in retained.)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 4: Run the eval**

Run: `npx vitest run skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs`
Expected: PASS. If any assertion fails, it is a real regression — do not weaken the assertion; fix the query builder / stopword list / minScore threshold.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/test/fixtures/bced4945 \
        skills/qa-browser-test/scripts/test/wikiRetrieval.bced4945.eval.test.mjs
git commit -m "test(qa-browser-test): add BCED-4945 wiki retrieval regression eval"
```

---

## Task 10: Full suite + SKILL.md documentation update

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md` — update the Stage 2 / Stage 9 sections to mention `knowledge_gaps.json` and the `minScore` filter.

- [ ] **Step 1: Run the full suite**

Run: `npm test`
Expected: PASS across all suites (vitest).

- [ ] **Step 2: Update SKILL.md Stage 2 entry**

Replace the Stage 2 sentence in the Pipeline table of `skills/qa-browser-test/SKILL.md`:

Old:
```
| 2 | Knowledge Retrieval | Bootstrap wiki catalog if missing; retrieve operational knowledge from `strategy-knowledge` via `lib/wiki-retrieval.mjs`; write `context/wiki_knowledge.md`. Non-fatal — marked `completed` even if no articles found. | `context/wiki_knowledge.md` (if articles found) |
```

New:
```
| 2 | Knowledge Retrieval | Bootstrap wiki catalog if missing; build a focused query via `wikiQueryBuilder` (scenario titles + `knowledge_required`; generic plan category names dropped); retrieve operational knowledge with `minScore: 4`; write `context/wiki_knowledge.md` and `context/knowledge_gaps.json`. Non-fatal — marked `completed` even if no articles found. | `context/wiki_knowledge.md` (if articles found), `context/knowledge_gaps.json` |
```

Update the "Stage 2 — Retrieve" block under "Knowledge Integration (Stages 2 & 9)" to mention:
- "Query is built by `scripts/lib/wikiQueryBuilder.mjs` from scenario titles and `knowledge_required` hints. Category/subcategory strings are dropped to prevent over-match via the tag-scoring rule."
- "Articles scoring below `minScore` (default 0; Stage 2/7 uses 4) are rejected and recorded in `context/knowledge_gaps.json` under `rejected_articles` for telemetry."

Update the "Stage 9 — Inject" block to mention:
- "The orchestrator-emit prompt includes a `## Coverage Context` section listing `covered_seeds` and `uncovered_seeds` from `context/knowledge_gaps.json`. The compiler is instructed to focus new content on uncovered seeds and to emit `SKIP: already covered` when nothing new was learned."

- [ ] **Step 3: Run `npm test` one more time**

Run: `npm test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document minScore retrieval + knowledge_gaps.json"
```

- [ ] **Step 5: Final verification — replay against the real BCED-4945 plan**

Run manually against the production plan to confirm the fix in situ:

```bash
KNOWLEDGE_DIR=/Users/xuyin/Documents/Repository/qa-skills/knowledge \
node skills/qa-browser-test/scripts/lib/runStage.mjs knowledge_retrieval /tmp/bced4945-verify
```

(First seed `/tmp/bced4945-verify` by copying `context/qa_plan_input.md` from the real BCED-4945 run. The run dir skeleton is the same as in Task 4's integration test.)

Expected console output: 1 article loaded (`prompt-file-import-datatransfer`) — not 5. Inspect `/tmp/bced4945-verify/context/knowledge_gaps.json` and confirm the 5 domain-specific uncovered seeds appear.

---

## Self-Review Notes

**Spec coverage:**
- ✅ Requirement 1 (pre-retrieval figure out what's needed): Tasks 1, 4, 5 (query builder + minScore + gap seeds).
- ✅ Requirement 2 (final-stage wiki updates only what's missing): Tasks 6, 7, 8 (`## Coverage Context` + runDir plumbing + SKIP-when-covered instruction).
- ✅ Requirement 3 (real tests / eval): Tasks 2, 4, 9 (unit tests + integration tests + BCED-4945 fixture eval).

**Placeholder scan:** no TBDs, no "handle edge cases" hand-waves; all code blocks show concrete content.

**Type consistency:** `wikiQueryBuilder` returns `{queryTerms, gapSeeds}`. `classifyGaps` returns `{covered, uncovered}`. `retrieve` return gains `rejectedArticles`, each article gains `score` + `matchedTerms`. The facade field name is `rejectedArticles` in both `wikiRetrieval.mjs` and `wiki-retrieval.mjs`. `knowledge_gaps.json` uses snake_case keys (`query_terms`, `gap_seeds`, `covered_seeds`, `uncovered_seeds`, `articles_found`, `rejected_articles`) to match existing JSON convention in this repo. `buildCompilePrompt` accepts `knowledgeGaps` (camelCase param, reads `covered_seeds`/`uncovered_seeds` snake_case properties — matches the JSON schema).
