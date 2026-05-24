# QA Plan XF Retrieval Reliability — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Phase 4.5 XF audit reliably retrieve and project cross-functional patterns by flipping the default-on gate, normalizing split-keyword frontmatter at catalog build time, enriching the feature keyword bag, auto-reindexing before retrieval, and projecting retrieved articles into auditor-ready reservoir entries — with TDD coverage that fails first.

**Architecture:** Five surfaces of repair, dependency-ordered: (1) one shared pure helper `xfArticleFrontmatter.mjs` parses and normalizes split-keyword frontmatter once; (2) `catalogBuilder.mjs` consumes that helper to persist `applies_to_keywords` in `_catalog.json`; (3) `xfReservoirProjection.mjs` consumes the same helper to build auditor reservoir entries; (4) `xfAuditEnv.mjs` flips default-on and tightens explicit-disabled handling; (5) `runPhase4_5.mjs` adds a catalog-reindex preflight, enriches the feature keyword bag with summary/description/draft/ledger, calls projection on retrieved articles, and writes `xf_feature_keyword_bag.json`. All new modules are pure (no I/O, no env, no time) except `xfCatalogPreflight.mjs` which is the spawn-edge wrapper for `node cmd-reindex.mjs`.

**Tech Stack:** Node 22 ESM, vitest, existing lightweight YAML frontmatter parser (`articleFrontmatter.parse`), existing tokenizer (`tokenBagOverlap.tokenize`), atomic file writers (`lib/json-io.mjs`). No new dependencies.

---

## Approach (dependency order)

The 12 surfaces touched fall into a strict topological order so each module can be implemented and tested independently before its consumers land:

1. **`skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs` (NEW, pure)** — shared helper that parses an XF article body, normalizes `applies_to_keywords` from canonical or `applies_to_feature_keywords` compatibility input, normalizes `target_category` aliases, and exposes a single validator. Must land first because both downstream consumers (catalog build + reservoir projection) MUST use it so they cannot drift.
2. **`skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` (MODIFY)** — call `xfArticleFrontmatter.normalizeKeywordsForCatalog()` for `type: cross_functional` entries; persist normalized `applies_to_keywords` even when the source uses `applies_to_feature_keywords`. Keep field-order additive (does not change content_hash for non-XF trees).
3. **`skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs` (NEW, pure)** — exports `projectXfReservoirArticle(article)` and `projectXfReservoirArticles(articles)`. Uses `xfArticleFrontmatter` to parse `body`, normalize keywords + target_category, fill all defaults per spec § Reservoir Projection, and validate required fields. Returns either an entry or a validation error.
4. **`skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` (MODIFY)** — flip `isXfAuditEnabled` semantics: unset → true; `true`/`1` → true; `false`/`0` → false; any other value → false (conservative).
5. **`skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` (MODIFY)** — extend `buildFeatureKeywordBag()` to accept summary, description, draft text, coverage ledger text; apply per-source character caps before tokenization; emit `{ tokens: Set<string>, perSource: SourceReport[] }` so the debug artifact can name `token_count_before_dedupe`. Sort + cap to 400 tokens after dedupe.
6. **`skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs` (NEW, I/O edge)** — spawn `node skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs <knowledgeDir>` from repo root with a hard timeout. Return `{ ok: true }` or `{ ok: false, command, exitCode, stderrExcerpt, stdoutExcerpt }`.
7. **`skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` (MODIFY)** — thread `featureSummary`, `featureDescription`, `draftMarkdown`, `coverageLedgerText` into `buildFeatureKeywordBag` and surface the sources report so the runtime can write the bag debug artifact.
8. **`skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` (MODIFY)** — accept already-projected reservoir entries verbatim (it already JSON-serializes the reservoir). Only widen the docstring to name the projection contract.
9. **`skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (MODIFY)** — call `xfCatalogPreflight` immediately after the env gate; on failure, write `xf_audit.json` with `reservoir_status: failed` and `reservoir_failure.source: 'catalog_reindex_failed'`. Pass enriched inputs into `buildXfAuditorInputs`. After `loadRelevantKnowledge`, run `projectXfReservoirArticles`; if any projection error appears, emit projection-invalid failure envelope (NOT downgraded by `FQPO_XF_RESERVOIR_OPTIONAL`). Write `xf_feature_keyword_bag.json`.
10. **`skills/qa-plan-orchestrator/SKILL.md` (MODIFY)** — document the default-on flip, `--no-xf-audit`, `FQPO_XF_AUDIT_ENABLED=false`, `FQPO_XF_RESERVOIR_OPTIONAL=1` semantics.
11. **`.env.example` (already in the right shape from a prior commit — VERIFY)** — confirm the XF audit comment block matches the spec text. No edit if already correct.
12. **`knowledge/_catalog.json` (REGENERATE)** — after items 1–9 land and tests pass, run reindex to persist the new `applies_to_keywords` derivations for the checked-in corpus.

Test files mirror source paths under existing `scripts/test/` trees. Every red test ((spec red test #N)) maps to at least one numbered step below.

---

## Files touched

| Path | NEW / MODIFY |
| --- | --- |
| `skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs` | NEW |
| `skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs` | NEW |
| `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` | MODIFY |
| `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs` | MODIFY (add new it() cases for derived `applies_to_keywords` + canonical-wins) |
| `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs` | NEW |
| `skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs` | NEW |
| `skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs` | NEW |
| `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs` | MODIFY (add real-corpus retrieval probes + conflict-fixture probe) |
| `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` | MODIFY |
| `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs` | MODIFY (add default-on cases) |
| `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` | MODIFY |
| `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs` | MODIFY (add enriched-source cases + caps + sources report) |
| `skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs` | NEW |
| `skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs` | NEW |
| `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` | MODIFY |
| `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs` | MODIFY (add new threaded sources) |
| `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` | MODIFY (doc-only widening) |
| `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` | MODIFY (assert projected-entry shape passthrough) |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | MODIFY |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs` | MODIFY (flip "unset → enabled" expectations into a new file or update — see Task 12) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` | MODIFY (now requires preflight stub) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs` | MODIFY (now requires preflight stub) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs` | NEW (red test #21) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs` | NEW (red test #13) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs` | NEW (red test #10) |
| `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs` | NEW (red test #12) |
| `skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs` | (unchanged unless flag still appears in --help; verify) |
| `skills/qa-plan-orchestrator/SKILL.md` | MODIFY |
| `.env.example` | VERIFY (already matches spec text) |
| `knowledge/cross_functional/xf_canonical_keyword_wins_conflict_fixture.md` | NEW (synthetic conflict probe fixture, status: draft, type: cross_functional) |
| `knowledge/_catalog.json` | REGENERATE via `bash skills/strategy-knowledge/scripts/run.sh reindex` |

---

## Task 1 — Shared XF frontmatter helper (lands first; everything else consumes it)

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs`
- Create: `skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs`

- [ ] **Step 1.1 — Write failing tests for the shared helper** (spec red tests #3 prerequisite, #5 prerequisite, #15 prerequisite)

Create `skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import {
  parseXfArticleBody,
  normalizeAppliesToKeywords,
  normalizeTargetCategory,
  CANONICAL_TARGET_CATEGORIES,
  TARGET_CATEGORY_ALIASES,
} from '../lib/xfArticleFrontmatter.mjs'

const BODY_CANONICAL = `---
type: cross_functional
pattern_id: x1
title: T1
status: draft
tier: edge
applies_to_keywords: [foo, bar]
applies_to_feature_keywords: [baz]
target_category: Regression
---
body text`

const BODY_SPLIT_ONLY = `---
type: cross_functional
pattern_id: x2
title: T2
status: draft
tier: edge
applies_to_feature_keywords: [picker, selector, panel]
applies_to_scenario_keywords: [dropdown, popover]
target_category: UI
---
body text`

describe('parseXfArticleBody — extracts XF-shaped frontmatter from raw markdown', () => {
  it('returns { frontmatter, body } via the existing lightweight parser', () => {
    const { frontmatter, body } = parseXfArticleBody(BODY_CANONICAL)
    expect(frontmatter.pattern_id).toBe('x1')
    expect(body.trim()).toBe('body text')
  })
  it('returns { frontmatter: null, body } when frontmatter is absent', () => {
    const r = parseXfArticleBody('no frontmatter here')
    expect(r.frontmatter).toBe(null)
  })
})

describe('normalizeAppliesToKeywords — compatibility for split keyword fields', () => {
  it('keeps canonical applies_to_keywords as the source of truth when both fields are present', () => {
    const r = normalizeAppliesToKeywords({
      applies_to_keywords: ['foo', 'bar'],
      applies_to_feature_keywords: ['baz'],
    })
    expect(r.keywords).toEqual(['foo', 'bar'])
    expect(r.source).toBe('canonical')
    expect(r.error).toBeNull()
  })
  it('derives keywords from applies_to_feature_keywords when canonical is absent', () => {
    const r = normalizeAppliesToKeywords({
      applies_to_feature_keywords: ['picker', 'selector', 'panel'],
    })
    expect(r.keywords).toEqual(['picker', 'selector', 'panel'])
    expect(r.source).toBe('feature_keywords_fallback')
    expect(r.error).toBeNull()
  })
  it('returns empty array (valid only for universal tier) when both are absent', () => {
    const r = normalizeAppliesToKeywords({})
    expect(r.keywords).toEqual([])
    expect(r.source).toBe('absent')
    expect(r.error).toBeNull()
  })
  it('treats non-array applies_to_keywords as malformed', () => {
    const r = normalizeAppliesToKeywords({ applies_to_keywords: 'foo' })
    expect(r.error).toContain('applies_to_keywords must be an array')
  })
  it('treats non-array applies_to_feature_keywords (when used as fallback) as malformed', () => {
    const r = normalizeAppliesToKeywords({ applies_to_feature_keywords: 'foo' })
    expect(r.error).toContain('applies_to_feature_keywords must be an array')
  })
})

describe('normalizeTargetCategory — alias bridge for current corpus', () => {
  it('passes canonical values through unchanged', () => {
    for (const c of CANONICAL_TARGET_CATEGORIES) {
      expect(normalizeTargetCategory(c)).toEqual({ value: c, error: null })
    }
  })
  it('maps each known alias to its canonical value', () => {
    expect(normalizeTargetCategory('Regression').value).toBe('Regression / Known Risks')
    expect(normalizeTargetCategory('UI').value).toBe('Core Functional Flows')
    expect(normalizeTargetCategory('Functional').value).toBe('Core Functional Flows')
    expect(normalizeTargetCategory('Error').value).toBe('Error Handling / Recovery')
    expect(normalizeTargetCategory('Export').value).toBe('Compatibility')
  })
  it('exposes TARGET_CATEGORY_ALIASES as a frozen map', () => {
    expect(Object.isFrozen(TARGET_CATEGORY_ALIASES)).toBe(true)
    expect(TARGET_CATEGORY_ALIASES.Regression).toBe('Regression / Known Risks')
  })
  it('returns an error for unknown values', () => {
    const r = normalizeTargetCategory('Foo')
    expect(r.value).toBe(null)
    expect(r.error).toContain('unknown target_category')
  })
  it('returns an error for missing/null value', () => {
    expect(normalizeTargetCategory(undefined).error).toContain('target_category')
    expect(normalizeTargetCategory(null).error).toContain('target_category')
    expect(normalizeTargetCategory('').error).toContain('target_category')
  })
})
```

- [ ] **Step 1.2 — Run the test and confirm it fails because the module does not exist**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs`
Expected: FAIL with `Failed to resolve import "../lib/xfArticleFrontmatter.mjs"`.

- [ ] **Step 1.3 — Implement the shared helper**

Create `skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs`:

```js
// Pure module: shared XF article frontmatter parser + normalizers.
// One source of truth for catalog build AND reservoir projection so they cannot drift.
// Uses the existing lightweight frontmatter parser (articleFrontmatter.parse) —
// NEVER ad-hoc string parsing, NEVER a new YAML dependency.
// No fs, no env, no time. Deterministic.

import { parse as parseFrontmatter } from './articleFrontmatter.mjs'

export const CANONICAL_TARGET_CATEGORIES = Object.freeze([
  'EndToEnd',
  'Core Functional Flows',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
  'cross-cut AC',
])

export const TARGET_CATEGORY_ALIASES = Object.freeze({
  Regression: 'Regression / Known Risks',
  UI: 'Core Functional Flows',
  Functional: 'Core Functional Flows',
  Error: 'Error Handling / Recovery',
  Export: 'Compatibility',
})

const CANONICAL_SET = new Set(CANONICAL_TARGET_CATEGORIES)

/**
 * Parse an article body via the existing lightweight frontmatter parser.
 * @param {string} body
 * @returns {{ frontmatter: object|null, body: string }}
 */
export function parseXfArticleBody(body) {
  return parseFrontmatter(body)
}

/**
 * Normalize an XF article's retrieval keyword field.
 * Precedence: canonical `applies_to_keywords` wins; fall back to
 * `applies_to_feature_keywords`; otherwise empty (valid only for tier: universal).
 *
 * @param {object} frontmatter
 * @returns {{ keywords: string[], source: 'canonical'|'feature_keywords_fallback'|'absent', error: string|null }}
 */
export function normalizeAppliesToKeywords(frontmatter) {
  const fm = frontmatter || {}
  const canonical = fm.applies_to_keywords
  const fallback = fm.applies_to_feature_keywords

  if (canonical !== undefined) {
    if (!Array.isArray(canonical)) {
      return { keywords: [], source: 'canonical', error: 'applies_to_keywords must be an array' }
    }
    return { keywords: canonical.map(String), source: 'canonical', error: null }
  }
  if (fallback !== undefined) {
    if (!Array.isArray(fallback)) {
      return { keywords: [], source: 'feature_keywords_fallback', error: 'applies_to_feature_keywords must be an array' }
    }
    return { keywords: fallback.map(String), source: 'feature_keywords_fallback', error: null }
  }
  return { keywords: [], source: 'absent', error: null }
}

/**
 * Normalize a target_category value: pass canonical through, map known aliases,
 * surface error for unknown / missing values.
 *
 * @param {unknown} raw
 * @returns {{ value: string|null, error: string|null }}
 */
export function normalizeTargetCategory(raw) {
  if (raw == null || raw === '') {
    return { value: null, error: 'target_category is required' }
  }
  const s = String(raw)
  if (CANONICAL_SET.has(s)) return { value: s, error: null }
  if (s in TARGET_CATEGORY_ALIASES) return { value: TARGET_CATEGORY_ALIASES[s], error: null }
  return { value: null, error: `unknown target_category ${s}` }
}
```

- [ ] **Step 1.4 — Run the test and confirm it passes**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs`
Expected: PASS, all 13 tests green.

- [ ] **Step 1.5 — Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs \
        skills/strategy-knowledge/scripts/test/xfArticleFrontmatter.test.mjs
git commit -m "feat(xf-retrieval): add shared xfArticleFrontmatter helper"
```

---

## Task 2 — Catalog builder persists normalized XF retrieval fields

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs`

- [ ] **Step 2.1 — Write failing tests for derived + canonical-wins** (spec red tests #3, #5)

Append to `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs` (after the existing describe blocks):

```js
describe('catalogBuilder XF compatibility normalization (spec red tests #3, #5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('derives applies_to_keywords from applies_to_feature_keywords when canonical is absent (red #3)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'split-only.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: split_only\n' +
      'title: SplitOnly\n' +
      'status: draft\n' +
      'tier: edge\n' +
      'applies_to_feature_keywords: [picker, selector, panel]\n' +
      'target_category: UI\n' +
      '---\nbody')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].applies_to_keywords).toEqual(['picker', 'selector', 'panel'])
  })

  it('keeps canonical applies_to_keywords authoritative when both fields are present (red #5)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'both.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: both\n' +
      'title: Both\n' +
      'status: draft\n' +
      'tier: edge\n' +
      'applies_to_keywords: [alpha, beta]\n' +
      'applies_to_feature_keywords: [gamma, delta]\n' +
      'target_category: Regression\n' +
      '---\nbody')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries[0].applies_to_keywords).toEqual(['alpha', 'beta'])
  })

  it('warns when applies_to_feature_keywords is malformed (non-array)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'bad.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: bad\n' +
      'title: Bad\n' +
      'status: draft\n' +
      'applies_to_feature_keywords: "not_array"\n' +
      'target_category: Regression\n' +
      '---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect('applies_to_keywords' in catalog.entries[0]).toBe(false)
    expect(warnings.some(w => w.includes('bad.md') && w.includes('applies_to_feature_keywords'))).toBe(true)
  })
})
```

- [ ] **Step 2.2 — Run the new tests and confirm they fail**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs`
Expected: FAIL — first new test fails because `entries[0].applies_to_keywords` is `undefined` (current catalog only persists `applies_to_keywords` when literally present in frontmatter).

- [ ] **Step 2.3 — Modify `catalogBuilder.mjs` to use `xfArticleFrontmatter.normalizeAppliesToKeywords` for XF entries**

In `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`, add the import at the top:

```js
import { normalizeAppliesToKeywords } from './xfArticleFrontmatter.mjs'
```

Replace the current `if (Array.isArray(frontmatter.applies_to_keywords)) { ... }` block (around lines 86-88) with:

```js
// XF compatibility normalization: only applies to cross_functional articles.
// Canonical `applies_to_keywords` wins; otherwise derive from
// `applies_to_feature_keywords`. Malformed shapes produce warnings + omitted field.
const isXf = (isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type) === 'cross_functional'
if (isXf) {
  const norm = normalizeAppliesToKeywords(frontmatter)
  if (norm.error) {
    warnings.push(`${bodyPath}: ${norm.error}`)
  } else if (norm.source !== 'absent') {
    entry.applies_to_keywords = norm.keywords
  }
} else if (Array.isArray(frontmatter.applies_to_keywords)) {
  entry.applies_to_keywords = frontmatter.applies_to_keywords.map(String)
}
```

- [ ] **Step 2.4 — Run the full catalogBuilder XF test file**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs`
Expected: PASS for all tests (both new and pre-existing ones).

- [ ] **Step 2.5 — Sanity: run all strategy-knowledge tests to confirm no regression in domain/operational paths**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/`
Expected: PASS. (The "byte-identical entries[] for domain+operational-only tree" invariant test must still pass.)

- [ ] **Step 2.6 — Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs \
        skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs
git commit -m "feat(xf-retrieval): normalize XF keyword frontmatter at catalog build time"
```

---

## Task 3 — Real-corpus retrieval probes + synthetic conflict fixture

**Files:**
- Modify: `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs`
- Create: `knowledge/cross_functional/xf_canonical_keyword_wins_conflict_fixture.md`

- [ ] **Step 3.1 — Add the synthetic conflict probe fixture** (spec red test #5 probe + acceptance criterion "Conflict probe proves canonical applies_to_keywords wins")

Create `knowledge/cross_functional/xf_canonical_keyword_wins_conflict_fixture.md`:

```
---
pattern_id: xf_canonical_keyword_wins_conflict_fixture
title: Conflict probe — canonical applies_to_keywords beats applies_to_feature_keywords
applies_when: feature uses the conflict-fixture probe in retrieval tests
skip_if: production retrieval, never matches a real feature
scenario_template: "Synthetic test fixture. Do not consume in production."
placeholders: []
acceptance_invariants: [Retrieval prefers applies_to_keywords over applies_to_feature_keywords when both are present]
target_category: Regression / Known Risks
applies_to_keywords: [canonicalprobetoken]
applies_to_feature_keywords: [compatibilityonlytoken]
tier: domain_tagged
minimum_keyword_overlap: 1
type: cross_functional
status: draft
created_by: xf-retrieval-reliability-plan
version: 1
created_at: 2026-05-24T00:00:00.000Z
---
## Synthetic conflict fixture

This article exists solely to anchor the canonical-vs-compatibility retrieval probe.
It must retrieve on `canonicalprobetoken` but NOT on `compatibilityonlytoken`.
```

- [ ] **Step 3.2 — Add failing real-corpus probe tests** (spec red tests #4, #7, plus conflict probe)

Append to `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs`:

```js
import { resolve } from 'node:path'

describe('wikiRetrieval — real corpus probes (spec red tests #4, #7, conflict probe)', () => {
  // The real knowledge dir at the repo root. These tests are guarded by the
  // catalog being present; the suite's existing helpers reindex if needed.
  const repoKb = resolve(import.meta.dirname, '../../../../knowledge')

  it('button probe returns xf_action_button_gated_during_initial_render_not_only_inflight (red #7, real corpus)', async () => {
    // The user-spec terms come from spec § Representative retrieval probe slugs.
    const res = await retrieve(repoKb, '', {
      type: 'cross_functional',
      keywords: 'personal view bookmark convert save',
      minOverlap: 2,
      includeUniversal: false,
      limit: 50,
      includeDeprecated: false,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('xf_action_button_gated_during_initial_render_not_only_inflight')
  })

  it('theme probe returns xf_theme_variant_visual_coverage_for_new_affordances (red #7)', async () => {
    const res = await retrieve(repoKb, '', {
      type: 'cross_functional',
      keywords: 'personal view bookmark convert dark mode subscription',
      minOverlap: 2,
      includeUniversal: false,
      limit: 50,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('xf_theme_variant_visual_coverage_for_new_affordances')
  })

  it('dropdown probe returns xf_dropdown_panel_flips_when_no_space_below (red #7)', async () => {
    const res = await retrieve(repoKb, '', {
      type: 'cross_functional',
      keywords: 'picker selector panel menu calendar color picker',
      minOverlap: 2,
      includeUniversal: false,
      limit: 50,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('xf_dropdown_panel_flips_when_no_space_below')
  })

  it('conflict-fixture probe — canonical token matches, compatibility-only token does NOT (red #5)', async () => {
    const hit = await retrieve(repoKb, '', {
      type: 'cross_functional',
      keywords: 'canonicalprobetoken',
      minOverlap: 1,
      limit: 50,
    })
    expect(hit.articles.map(a => a.slug)).toContain('xf_canonical_keyword_wins_conflict_fixture')

    const miss = await retrieve(repoKb, '', {
      type: 'cross_functional',
      keywords: 'compatibilityonlytoken',
      minOverlap: 1,
      limit: 50,
    })
    expect(miss.articles.map(a => a.slug)).not.toContain('xf_canonical_keyword_wins_conflict_fixture')
  })

  it('retrieval consumes catalog-normalized applies_to_keywords (red #4) — fixture body has neither side parseable at lookup time', async () => {
    // Sanity: the wikiRetrieval module reads from _catalog.json. After reindex,
    // entries with only applies_to_feature_keywords in markdown still have
    // applies_to_keywords on the catalog entry — this is what enables the
    // theme/button/dropdown probes above to succeed.
    const { readFileSync } = await import('node:fs')
    const { join: pjoin } = await import('node:path')
    const catalog = JSON.parse(readFileSync(pjoin(repoKb, '_catalog.json'), 'utf8'))
    const theme = catalog.entries.find(e => e.slug === 'xf_theme_variant_visual_coverage_for_new_affordances')
    expect(theme).toBeDefined()
    expect(Array.isArray(theme.applies_to_keywords)).toBe(true)
    expect(theme.applies_to_keywords.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 3.3 — Run the new probes and confirm they fail until catalog is regenerated**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs`
Expected: FAIL — the real-corpus probes fail because `_catalog.json` has not yet been regenerated to include the derived `applies_to_keywords` (Task 12 regenerates it). The conflict fixture must also not be in the catalog yet.

- [ ] **Step 3.4 — Regenerate the catalog as part of this task to make the new tests pass**

Run: `bash skills/strategy-knowledge/scripts/run.sh reindex`
Expected: STDOUT line like `Indexed 34 articles (... 34 cross_functional). 0 warnings.` (counts will reflect the new fixture file).

- [ ] **Step 3.5 — Run the probe suite again and confirm PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs`
Expected: PASS for all probe cases.

- [ ] **Step 3.6 — Commit**

```bash
git add skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs \
        knowledge/cross_functional/xf_canonical_keyword_wins_conflict_fixture.md \
        knowledge/_catalog.json knowledge/_index.md
git commit -m "test(xf-retrieval): add real-corpus probes + canonical-wins conflict fixture"
```

---

## Task 4 — XF reservoir projection (pure helper)

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs`
- Create: `skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs`

- [ ] **Step 4.1 — Write failing tests for projection** (spec red tests #8, #9 prerequisite, #14, #15, #18)

Create `skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { projectXfReservoirArticle, projectXfReservoirArticles } from '../lib/xfReservoirProjection.mjs'

const ARTICLE_FULL = {
  slug: 'xf_pattern_one',
  title: 'Pat 1',
  type: 'cross_functional',
  tags: [],
  status: 'draft',
  score: 5,
  matchedTerms: ['foo'],
  body: `---
pattern_id: xf_pattern_one
title: Pat 1
status: draft
tier: edge
applies_to_keywords: [foo, bar]
applies_when: feature has X
skip_if: feature is read-only
target_category: Regression
placeholders: [name]
scenario_template: "Open <name> and click X. Expect Y."
acceptance_invariants: [X must be Y]
priority_hint: P1
---
body text`,
}

describe('projectXfReservoirArticle — required fields + canonical normalization (red #8, #15)', () => {
  it('returns pattern_id, target_category (canonical), scenario_template, normalized keywords', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.error).toBe(null)
    expect(r.entry.pattern_id).toBe('xf_pattern_one')
    expect(r.entry.target_category).toBe('Regression / Known Risks') // alias normalized
    expect(r.entry.scenario_template).toContain('Open <name>')
    expect(r.entry.applies_to_keywords).toEqual(['foo', 'bar'])
    expect(r.entry.slug).toBe('xf_pattern_one')
    expect(r.entry.title).toBe('Pat 1')
    expect(r.entry.status).toBe('draft')
    expect(r.entry.tier).toBe('edge')
    expect(r.entry.priority_hint).toBe('P1')
    expect(r.entry.body).toContain('body text')
    expect(r.entry.score).toBe(5)
    expect(r.entry.matchedTerms).toEqual(['foo'])
  })

  it('coerces applies_when scalar to one-item array', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.entry.applies_when).toEqual(['feature has X'])
  })

  it('coerces skip_if scalar to one-item array', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.entry.skip_if).toEqual(['feature is read-only'])
  })

  it('defaults applies_when_logic to "any"', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.entry.applies_when_logic).toBe('any')
  })

  it('defaults applies_to_scenarios to null when target_category is not cross-cut AC', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.entry.applies_to_scenarios).toBe(null)
  })
})

describe('projectXfReservoirArticle — tier defaults (red #14)', () => {
  it('preserves tier: core', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'tier: edge', 'tier: core')
    const r = projectXfReservoirArticle(a)
    expect(r.entry.tier).toBe('core')
    expect(r.entry.minimum_keyword_overlap).toBe(2)
  })
  it('preserves tier: edge with default minimum_keyword_overlap 2', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.entry.tier).toBe('edge')
    expect(r.entry.minimum_keyword_overlap).toBe(2)
  })
  it('defaults tier to domain_tagged when keywords are non-empty and tier is absent', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'tier: edge\n', '')
    const r = projectXfReservoirArticle(a)
    expect(r.entry.tier).toBe('domain_tagged')
    expect(r.entry.minimum_keyword_overlap).toBe(2)
  })
  it('defaults tier to universal when applies_to_keywords is empty array', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'tier: edge\napplies_to_keywords: [foo, bar]\n',
      'applies_to_keywords: []\n')
    const r = projectXfReservoirArticle(a)
    expect(r.entry.tier).toBe('universal')
    expect(r.entry.minimum_keyword_overlap).toBe(0)
  })
  it('preserves explicit minimum_keyword_overlap', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'priority_hint: P1',
      'priority_hint: P1\nminimum_keyword_overlap: 5')
    const r = projectXfReservoirArticle(a)
    expect(r.entry.minimum_keyword_overlap).toBe(5)
  })
})

describe('projectXfReservoirArticle — target_category validation (red #15)', () => {
  it.each([
    ['Regression', 'Regression / Known Risks'],
    ['UI', 'Core Functional Flows'],
    ['Functional', 'Core Functional Flows'],
    ['Error', 'Error Handling / Recovery'],
    ['Export', 'Compatibility'],
  ])('normalizes alias %s → %s', (src, dst) => {
    const a = withFrontmatter(ARTICLE_FULL, 'target_category: Regression', `target_category: ${src}`)
    const r = projectXfReservoirArticle(a)
    expect(r.error).toBe(null)
    expect(r.entry.target_category).toBe(dst)
  })

  it('errors on unknown target_category', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'target_category: Regression', 'target_category: NotAThing')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toContain('unknown target_category NotAThing')
    expect(r.entry).toBe(null)
  })
})

describe('projectXfReservoirArticle — cross-cut AC rules (red #18)', () => {
  it('requires acceptance_invariants non-empty for cross-cut AC', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'target_category: Regression',
      'target_category: cross-cut AC')
    const a2 = withFrontmatter(a,
      'acceptance_invariants: [X must be Y]',
      'acceptance_invariants: []')
    const r = projectXfReservoirArticle(a2)
    expect(r.error).toContain('acceptance_invariants')
  })

  it('requires applies_to_scenarios for cross-cut AC', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'target_category: Regression',
      'target_category: cross-cut AC')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toContain('applies_to_scenarios')
  })

  it('skips scenario_template requirement for cross-cut AC', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'target_category: Regression\nplaceholders: [name]\nscenario_template: "Open <name> and click X. Expect Y."',
      'target_category: cross-cut AC\nplaceholders: []\napplies_to_scenarios: [scenario_match]')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toBe(null)
    expect(r.entry.scenario_template).toBe(null)
  })
})

describe('projectXfReservoirArticle — required-field validation', () => {
  it('errors when pattern_id is missing', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'pattern_id: xf_pattern_one\n', '')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toContain('pattern_id')
  })
  it('errors when applies_when is missing', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'applies_when: feature has X\n', '')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toContain('applies_when')
  })
  it('errors when scenario_template is missing for non cross-cut category', () => {
    const a = withFrontmatter(ARTICLE_FULL,
      'scenario_template: "Open <name> and click X. Expect Y."\n', '')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toContain('scenario_template')
  })
})

describe('projectXfReservoirArticles — batch + named-slug error message', () => {
  it('returns { entries, errors } and names the offending slug in error', () => {
    const bad = withFrontmatter(ARTICLE_FULL, 'target_category: Regression', 'target_category: Foo')
    const r = projectXfReservoirArticles([ARTICLE_FULL, bad])
    expect(r.entries).toHaveLength(1)
    expect(r.entries[0].pattern_id).toBe('xf_pattern_one')
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0]).toContain('xf_pattern_one')
    expect(r.errors[0]).toContain('unknown target_category Foo')
  })
})

// Helper — pure: build a new article object with one frontmatter substitution
function withFrontmatter(article, find, replace) {
  return { ...article, body: article.body.replace(find, replace) }
}
```

- [ ] **Step 4.2 — Run the tests and confirm they fail (module does not exist)**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs`
Expected: FAIL with `Failed to resolve import "../lib/xfReservoirProjection.mjs"`.

- [ ] **Step 4.3 — Implement `xfReservoirProjection.mjs`**

Create `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs`:

```js
// Pure module: projects retrieved cross_functional articles into auditor-ready
// reservoir entries. Uses the shared xfArticleFrontmatter helper so catalog
// build and projection cannot drift. No fs, no env, no time, no LLM.

import {
  parseXfArticleBody,
  normalizeAppliesToKeywords,
  normalizeTargetCategory,
} from './xfArticleFrontmatter.mjs'

const ACCEPTED_TIERS = new Set(['universal', 'domain_tagged', 'core', 'edge'])

/**
 * Project one retrieval article into an auditor reservoir entry.
 *
 * @param {{
 *   slug: string, title?: string, type?: string, tags?: string[],
 *   body: string, status?: string, score?: number|null, matchedTerms?: string[],
 * }} article
 * @returns {{ entry: object|null, error: string|null }}
 */
export function projectXfReservoirArticle(article) {
  if (!article || typeof article !== 'object') {
    return { entry: null, error: 'article is required' }
  }
  if (!article.slug) {
    return { entry: null, error: 'slug is required from retrieval metadata' }
  }
  const { frontmatter } = parseXfArticleBody(article.body || '')
  const fm = frontmatter || {}

  const pattern_id = fm.pattern_id
  if (!pattern_id || typeof pattern_id !== 'string') {
    return { entry: null, error: `${article.slug}: pattern_id is required and must be a non-empty string` }
  }
  const title = fm.title || article.title
  if (!title) {
    return { entry: null, error: `${article.slug}: title is required` }
  }

  const kw = normalizeAppliesToKeywords(fm)
  if (kw.error) {
    return { entry: null, error: `${article.slug}: ${kw.error}` }
  }

  const tc = normalizeTargetCategory(fm.target_category)
  if (tc.error) {
    return { entry: null, error: `${article.slug}: ${tc.error}` }
  }
  const target_category = tc.value

  // tier resolution
  const rawTier = typeof fm.tier === 'string' && fm.tier !== '' ? fm.tier : null
  let tier
  if (rawTier && ACCEPTED_TIERS.has(rawTier)) {
    tier = rawTier
  } else if (rawTier) {
    return { entry: null, error: `${article.slug}: unknown tier ${rawTier}` }
  } else {
    tier = kw.keywords.length === 0 ? 'universal' : 'domain_tagged'
  }
  if (tier === 'universal' && kw.keywords.length !== 0) {
    return { entry: null, error: `${article.slug}: tier 'universal' requires empty applies_to_keywords` }
  }

  // minimum_keyword_overlap: explicit > tier default
  let minimum_keyword_overlap
  if ('minimum_keyword_overlap' in fm) {
    const n = Number(fm.minimum_keyword_overlap)
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
      return { entry: null, error: `${article.slug}: minimum_keyword_overlap must be a non-negative integer` }
    }
    minimum_keyword_overlap = n
  } else {
    minimum_keyword_overlap = tier === 'universal' ? 0 : 2
  }

  // applies_when — required; coerce scalar to array
  const applies_when = coerceStringArray(fm.applies_when)
  if (applies_when === null || applies_when.length === 0) {
    return { entry: null, error: `${article.slug}: applies_when is required` }
  }
  const applies_when_logic = (fm.applies_when_logic === 'all' || fm.applies_when_logic === 'any')
    ? fm.applies_when_logic
    : 'any'

  // skip_if — optional; default empty array; coerce scalar
  const skip_if = coerceStringArray(fm.skip_if) || []

  // placeholders — default empty array
  const placeholders = Array.isArray(fm.placeholders) ? fm.placeholders.map(String) : []

  const isCrossCut = target_category === 'cross-cut AC'

  // scenario_template — required unless cross-cut AC
  let scenario_template = null
  if (!isCrossCut) {
    if (!fm.scenario_template || typeof fm.scenario_template !== 'string') {
      return { entry: null, error: `${article.slug}: scenario_template is required when target_category is not 'cross-cut AC'` }
    }
    scenario_template = fm.scenario_template
  }

  // applies_to_scenarios — required when cross-cut AC; null otherwise
  let applies_to_scenarios = null
  if (isCrossCut) {
    if (fm.applies_to_scenarios == null) {
      return { entry: null, error: `${article.slug}: applies_to_scenarios is required when target_category is 'cross-cut AC'` }
    }
    applies_to_scenarios = fm.applies_to_scenarios
  }

  // acceptance_invariants — required non-empty for cross-cut AC
  const acceptance_invariants = coerceStringArray(fm.acceptance_invariants) || []
  if (isCrossCut && acceptance_invariants.length === 0) {
    return { entry: null, error: `${article.slug}: acceptance_invariants must be a non-empty array when target_category is 'cross-cut AC'` }
  }

  const status = fm.status || article.status || 'draft'
  const priority_hint = fm.priority_hint || 'P2'

  const body = typeof article.body === 'string' ? article.body : ''

  return {
    entry: {
      slug: article.slug,
      pattern_id,
      title: String(title),
      status,
      tier,
      applies_to_keywords: kw.keywords,
      ...(Array.isArray(fm.applies_to_feature_keywords) ? { applies_to_feature_keywords: fm.applies_to_feature_keywords.map(String) } : {}),
      ...(Array.isArray(fm.applies_to_scenario_keywords) ? { applies_to_scenario_keywords: fm.applies_to_scenario_keywords.map(String) } : {}),
      minimum_keyword_overlap,
      applies_when,
      applies_when_logic,
      skip_if,
      target_category,
      placeholders,
      scenario_template,
      applies_to_scenarios,
      acceptance_invariants,
      priority_hint,
      body,
      score: article.score ?? null,
      matchedTerms: Array.isArray(article.matchedTerms) ? [...article.matchedTerms] : [],
    },
    error: null,
  }
}

/**
 * @param {Array<object>} articles
 * @returns {{ entries: object[], errors: string[] }}
 */
export function projectXfReservoirArticles(articles) {
  const entries = []
  const errors = []
  for (const a of (articles || [])) {
    const r = projectXfReservoirArticle(a)
    if (r.error) errors.push(r.error)
    else entries.push(r.entry)
  }
  return { entries, errors }
}

// Coerce a scalar string or array-of-strings into an array. Returns null when
// input is null/undefined; returns [] for empty array. Non-string array items
// are stringified to preserve YAML-parse fidelity.
function coerceStringArray(v) {
  if (v == null) return null
  if (Array.isArray(v)) return v.map(String)
  return [String(v)]
}
```

- [ ] **Step 4.4 — Run the projection tests and confirm PASS**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs`
Expected: PASS for all tests.

- [ ] **Step 4.5 — Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs \
        skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs
git commit -m "feat(xf-retrieval): add xfReservoirProjection helper for auditor-ready entries"
```

---

## Task 5 — XF corpus health test (driven by shared helper)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs`

- [ ] **Step 5.1 — Write the corpus health test** (spec red tests #6, #16, #17, #18)

Create `skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs`:

```js
// Corpus health test for knowledge/cross_functional/*.md.
// Driven by the SAME shared helper (xfArticleFrontmatter) as the catalog
// builder and reservoir projection, so the three contracts cannot drift.
// Uses the existing lightweight frontmatter parser (NEVER ad-hoc string parsing).

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseXfArticleBody, normalizeAppliesToKeywords, normalizeTargetCategory } from '../lib/xfArticleFrontmatter.mjs'
import { projectXfReservoirArticle } from '../lib/xfReservoirProjection.mjs'

const XF_DIR = resolve(import.meta.dirname, '../../../../knowledge/cross_functional')

function readXfArticles() {
  return readdirSync(XF_DIR)
    .filter(f => f.endsWith('.md') && !f.startsWith('_'))
    .map(f => {
      const body = readFileSync(join(XF_DIR, f), 'utf8')
      const { frontmatter } = parseXfArticleBody(body)
      return { file: f, body, frontmatter: frontmatter || {} }
    })
}

describe('XF corpus health (spec red tests #6, #16, #17, #18)', () => {
  const all = readXfArticles()
  // Active = status not 'deprecated' (missing = draft per default).
  const active = all.filter(a => (a.frontmatter.status || 'draft') !== 'deprecated')

  it('finds active XF articles to validate (sanity)', () => {
    expect(active.length).toBeGreaterThan(0)
  })

  it('every active XF article has type: cross_functional', () => {
    const bad = active.filter(a => a.frontmatter.type !== 'cross_functional')
    expect(bad.map(a => a.file)).toEqual([])
  })

  it('every active XF article has a non-empty pattern_id (red #6 partial)', () => {
    const bad = active.filter(a => !a.frontmatter.pattern_id)
    expect(bad.map(a => a.file)).toEqual([])
  })

  it('every active XF article has a usable retrieval keyword source — canonical or derivable (red #6)', () => {
    const bad = active.filter(a => {
      const kw = normalizeAppliesToKeywords(a.frontmatter)
      if (kw.error) return true
      if (kw.source === 'absent') {
        // valid only for tier: universal
        return a.frontmatter.tier !== 'universal'
      }
      return false
    })
    expect(bad.map(a => `${a.file}: missing usable keyword source`)).toEqual([])
  })

  it('every active XF article has a known target_category — alias or canonical (red #16)', () => {
    const bad = active.filter(a => {
      const tc = normalizeTargetCategory(a.frontmatter.target_category)
      return tc.error !== null
    })
    expect(bad.map(a => `${a.file}: ${normalizeTargetCategory(a.frontmatter.target_category).error}`)).toEqual([])
  })

  it('skips deprecated and template files (red #17)', () => {
    const deprecated = all.filter(a => a.frontmatter.status === 'deprecated')
    const templates = readdirSync(XF_DIR).filter(f => f.startsWith('_'))
    expect(active.length + deprecated.length).toBe(all.length)
    expect(templates.every(t => !active.some(a => a.file === t))).toBe(true)
  })

  it('every active XF article passes the full projection contract (red #18 for cross-cut AC)', () => {
    const errors = []
    for (const a of active) {
      const r = projectXfReservoirArticle({
        slug: a.file.replace(/\.md$/, ''),
        body: a.body,
        title: a.frontmatter.title,
      })
      if (r.error) errors.push(r.error)
    }
    expect(errors).toEqual([])
  })
})
```

- [ ] **Step 5.2 — Run the corpus health test**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs`
Expected: PASS — the current corpus uses split keywords and alias target_categories that the projection contract now normalizes. If any article fails (e.g. an XF article missing `pattern_id`), surface the failure list and fix the offending markdown in this task before proceeding.

- [ ] **Step 5.3 — Commit**

```bash
git add skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs
git commit -m "test(xf-retrieval): add XF corpus health test (shared-helper driven)"
```

---

## Task 6 — Default-on env gate

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs`

- [ ] **Step 6.1 — Write failing tests for default-on semantics** (spec red tests #1, #2)

Append to `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs`:

```js
describe('isXfAuditEnabled — default-on semantics (spec red tests #1, #2)', () => {
  it('returns true when FQPO_XF_AUDIT_ENABLED is unset (red #1)', () => {
    expect(isXfAuditEnabled({})).toBe(true)
  })
  it('returns true for "true"/"1"/"TRUE" (case-insensitive)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '1' })).toBe(true)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'TRUE' })).toBe(true)
  })
  it('returns false for "false"/"0" (red #2)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '0' })).toBe(false)
  })
  it('returns false for any other explicit value (conservative)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'yes' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'on' })).toBe(false)
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'maybe' })).toBe(false)
  })
})
```

- [ ] **Step 6.2 — Run the test and confirm the unset case fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs`
Expected: FAIL — "returns true when FQPO_XF_AUDIT_ENABLED is unset" fails because current implementation returns `false` when `raw == null`.

- [ ] **Step 6.3 — Update `isXfAuditEnabled` to default-on**

Edit `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` — replace the entire `isXfAuditEnabled` function body with:

```js
const FALSY_VALUES = new Set(['false', '0'])

export function isXfAuditEnabled(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_ENABLED
  if (raw == null) return true
  const v = String(raw).toLowerCase()
  if (TRUTHY_VALUES.has(v)) return true
  // false / 0 → explicitly disabled. Any other value → disabled (conservative).
  return false
}
```

(Add `FALSY_VALUES` at top-of-file even though the body uses an inverted check — kept for symmetry and future readability; OR drop it if linter complains. The acceptable minimal implementation is what's shown above.)

- [ ] **Step 6.4 — Run the test and confirm PASS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs`
Expected: PASS — all 4 new cases plus existing `isReservoirOptional` + `isXfAuditDisabledByCli` cases stay green.

- [ ] **Step 6.5 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs \
        skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs
git commit -m "feat(xf-retrieval): default Phase 4.5 XF audit to enabled"
```

---

## Task 7 — Feature keyword bag enrichment with caps + per-source report

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs`

- [ ] **Step 7.1 — Write failing tests for enriched sources, caps, and per-source report** (spec red test #11)

Append to `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs`:

```js
import { buildFeatureKeywordBagReport, FEATURE_KEYWORD_SOURCE_CAPS, FEATURE_KEYWORD_FINAL_CAP } from '../lib/featureKeywordBag.mjs'

describe('buildFeatureKeywordBagReport — enriched sources, caps, sorted output (spec red test #11)', () => {
  it('includes tokens from summary, description, draft text, coverage ledger (red #11)', () => {
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [],
      jiraComponents: [],
      phase1Keywords: '',
      featureSummary: 'alphasummary',
      featureDescription: 'betadescription',
      draftMarkdown: 'gammadraft',
      coverageLedgerText: 'deltaledger',
    })
    expect(report.keywords).toEqual(['alphasummary', 'betadescription', 'deltaledger', 'gammadraft'].sort())
  })

  it('emits sources_used in fixed source order with char_count + token_count_before_dedupe', () => {
    const report = buildFeatureKeywordBagReport({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: 'shortcut convert',
      featureSummary: 'open library',
      featureDescription: 'click button',
      draftMarkdown: 'plan body',
      coverageLedgerText: 'ledger row',
    })
    expect(report.sources_used.map(s => s.source)).toEqual([
      'jira_labels',
      'jira_components',
      'source_family_analysis',
      'feature_summary',
      'feature_description',
      'phase4b_draft',
      'coverage_ledger',
    ])
    for (const s of report.sources_used) {
      expect(typeof s.included).toBe('boolean')
      expect(typeof s.char_count).toBe('number')
      expect(typeof s.token_count_before_dedupe).toBe('number')
    }
  })

  it('truncates each source to its cap BEFORE tokenization', () => {
    const long = 'x'.repeat(50_000) + ' uniquetokenpastcap'
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [], jiraComponents: [], phase1Keywords: '',
      featureSummary: '', featureDescription: '',
      draftMarkdown: long, coverageLedgerText: '',
    })
    // draft cap is 30_000; "uniquetokenpastcap" sits at offset > 50_000 and must be dropped.
    expect(report.keywords).not.toContain('uniquetokenpastcap')
  })

  it('exports FEATURE_KEYWORD_SOURCE_CAPS with the spec caps', () => {
    expect(FEATURE_KEYWORD_SOURCE_CAPS).toEqual({
      source_family_analysis: 20_000,
      feature_summary: 2_000,
      feature_description: 8_000,
      phase4b_draft: 30_000,
      coverage_ledger: 30_000,
    })
  })

  it('sorts the final bag and caps at 400 tokens', () => {
    expect(FEATURE_KEYWORD_FINAL_CAP).toBe(400)
    // generate >400 unique alphanumeric tokens
    const many = Array.from({ length: 500 }, (_, i) => `tok${i}`).join(' ')
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [], jiraComponents: [], phase1Keywords: many,
      featureSummary: '', featureDescription: '', draftMarkdown: '', coverageLedgerText: '',
    })
    expect(report.keywords.length).toBe(400)
    expect(report.keywords).toEqual([...report.keywords].sort())
  })

  it('legacy buildFeatureKeywordBag stays Set-shaped for back-compat', () => {
    const bag = buildFeatureKeywordBag({ jiraLabels: ['a'], jiraComponents: ['b'], phase1Keywords: 'c' })
    expect(bag).toBeInstanceOf(Set)
    expect([...bag].sort()).toEqual(['a', 'b', 'c'])
  })
})
```

- [ ] **Step 7.2 — Run the tests and confirm they fail (new export does not exist)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs`
Expected: FAIL — `buildFeatureKeywordBagReport`, `FEATURE_KEYWORD_SOURCE_CAPS`, `FEATURE_KEYWORD_FINAL_CAP` are undefined.

- [ ] **Step 7.3 — Implement enriched builder**

Replace the body of `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` with:

```js
// Pure module: build a Set<string> of lowercased alphanumeric tokens from the
// enriched feature-context bundle. Conforms to ADR-0002 (token-bag rules).
// No fs, no env, no time. Deterministic.

import { tokenize } from '../../../strategy-knowledge/scripts/lib/tokenBagOverlap.mjs'

export const FEATURE_KEYWORD_SOURCE_CAPS = Object.freeze({
  source_family_analysis: 20_000,
  feature_summary: 2_000,
  feature_description: 8_000,
  phase4b_draft: 30_000,
  coverage_ledger: 30_000,
})

export const FEATURE_KEYWORD_FINAL_CAP = 400

// Fixed source order — the debug artifact's sources_used MUST be emitted in this order.
const SOURCE_ORDER = [
  'jira_labels',
  'jira_components',
  'source_family_analysis',
  'feature_summary',
  'feature_description',
  'phase4b_draft',
  'coverage_ledger',
]

/**
 * Build the keyword bag AND a per-source report that operators can read from
 * <runDir>/xf_feature_keyword_bag.json.
 *
 * @param {{
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   phase1Keywords?: string | string[] | Set<string> | null,
 *   featureSummary?: string | null,
 *   featureDescription?: string | null,
 *   draftMarkdown?: string | null,
 *   coverageLedgerText?: string | null,
 * }} ctx
 * @returns {{
 *   keywords: string[],
 *   keyword_count: number,
 *   sources_used: Array<{ source: string, included: boolean, char_count: number, token_count_before_dedupe: number, path: string|null }>,
 * }}
 */
export function buildFeatureKeywordBagReport(ctx = {}) {
  const sourceContents = {
    jira_labels: { raw: (ctx.jiraLabels || []).join(' '), path: null, cap: null },
    jira_components: { raw: (ctx.jiraComponents || []).join(' '), path: null, cap: null },
    source_family_analysis: { raw: stringifyMaybe(ctx.phase1Keywords), path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.source_family_analysis },
    feature_summary: { raw: ctx.featureSummary || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.feature_summary },
    feature_description: { raw: ctx.featureDescription || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.feature_description },
    phase4b_draft: { raw: ctx.draftMarkdown || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.phase4b_draft },
    coverage_ledger: { raw: ctx.coverageLedgerText || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.coverage_ledger },
  }

  const sources_used = []
  const allTokens = new Set()

  for (const source of SOURCE_ORDER) {
    const { raw, path, cap } = sourceContents[source]
    const truncated = cap == null ? raw : raw.slice(0, cap)
    const charCount = truncated.length
    const tokens = tokenize(truncated)
    sources_used.push({
      source,
      included: truncated.length > 0,
      char_count: charCount,
      token_count_before_dedupe: tokens.size,
      path,
    })
    for (const tok of tokens) allTokens.add(tok)
  }

  const sorted = [...allTokens].sort()
  const capped = sorted.slice(0, FEATURE_KEYWORD_FINAL_CAP)

  return {
    keywords: capped,
    keyword_count: capped.length,
    sources_used,
  }
}

/**
 * Back-compat: existing callers receive a Set<string>. Implemented in terms
 * of buildFeatureKeywordBagReport for a single source of truth.
 *
 * @param {object} ctx
 * @returns {Set<string>}
 */
export function buildFeatureKeywordBag(ctx = {}) {
  const report = buildFeatureKeywordBagReport(ctx)
  return new Set(report.keywords)
}

/**
 * AC-INPUTS-2: Resolve the Phase 4b draft path the auditor reads.
 * Wrapper around the canonical resolvePreviousDraftPath helper from runPhase.mjs.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {object} task
 * @returns {Promise<string>}
 */
export async function resolvePhase4DraftPath(featureId, runDir, task) {
  const { resolvePreviousDraftPath } = await import('./runPhase.mjs')
  return resolvePreviousDraftPath(task, runDir, 'phase4_5')
}

function stringifyMaybe(v) {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.join(' ')
  if (v instanceof Set) return [...v].join(' ')
  return ''
}
```

- [ ] **Step 7.4 — Run the tests and confirm PASS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs`
Expected: PASS — all new and pre-existing cases green.

- [ ] **Step 7.5 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs \
        skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs
git commit -m "feat(xf-retrieval): enrich feature keyword bag with summary/description/draft/ledger + caps"
```

---

## Task 8 — Thread enriched sources through `buildXfAuditorInputs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs`

- [ ] **Step 8.1 — Write failing test for threaded enriched sources**

Append to `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs`:

```js
describe('buildXfAuditorInputs — threaded enriched sources (spec § Feature Keyword Bag Enrichment)', () => {
  it('threads featureSummary, featureDescription, draftMarkdown, coverageLedgerText into keyword bag', () => {
    const bundle = buildXfAuditorInputs({
      issueKey: 'X-1',
      jiraSummary: 'alphasummary',
      jiraDescription: 'betadescription',
      jiraLabels: [],
      jiraComponents: [],
      draftMarkdown: '# Plan\n\ngammadraft\n',
      coverageLedgerText: 'deltaledger',
      priorXfAuditJson: null,
      phase1Keywords: 'epsilonphase1',
    })
    expect(bundle.feature_keyword_bag).toEqual(
      expect.arrayContaining(['alphasummary', 'betadescription', 'deltaledger', 'epsilonphase1', 'gammadraft'])
    )
  })

  it('exposes feature_keyword_bag_report when requested', () => {
    const bundle = buildXfAuditorInputs({
      issueKey: 'X-1', jiraSummary: '', jiraDescription: '',
      jiraLabels: [], jiraComponents: [],
      draftMarkdown: 'plan body',
      coverageLedgerText: null, priorXfAuditJson: null,
      phase1Keywords: null,
    })
    expect(bundle.feature_keyword_bag_report).toBeDefined()
    expect(bundle.feature_keyword_bag_report.sources_used.map(s => s.source))
      .toEqual([
        'jira_labels', 'jira_components', 'source_family_analysis',
        'feature_summary', 'feature_description', 'phase4b_draft', 'coverage_ledger',
      ])
  })
})
```

- [ ] **Step 8.2 — Run and confirm fail**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs`
Expected: FAIL — `bundle.feature_keyword_bag` lacks `gammadraft` because `draftMarkdown` is not yet threaded.

- [ ] **Step 8.3 — Update `buildXfAuditorInputs` to thread the enriched sources**

In `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs`, replace the `buildXfAuditorInputs` function with:

```js
import { buildFeatureKeywordBagReport } from './featureKeywordBag.mjs'

export function buildXfAuditorInputs(ctx) {
  const report = buildFeatureKeywordBagReport({
    jiraLabels: ctx.jiraLabels || [],
    jiraComponents: ctx.jiraComponents || [],
    phase1Keywords: ctx.phase1Keywords ?? null,
    featureSummary: ctx.jiraSummary || '',
    featureDescription: ctx.jiraDescription || '',
    draftMarkdown: ctx.draftMarkdown || '',
    coverageLedgerText: ctx.coverageLedgerText ?? null,
  })
  return {
    issue_key: ctx.issueKey,
    jira_summary: ctx.jiraSummary || '',
    jira_description: ctx.jiraDescription || '',
    jira_labels: [...(ctx.jiraLabels || [])],
    jira_components: [...(ctx.jiraComponents || [])],
    out_of_scope_section: parseExplicitExclusions(ctx.draftMarkdown),
    coverage_ledger_text: ctx.coverageLedgerText ?? null,
    feature_keyword_bag: report.keywords,
    feature_keyword_bag_report: report,
  }
}
```

(Remove the now-unused `import { buildFeatureKeywordBag } from './featureKeywordBag.mjs'` if it's no longer referenced. Keep `parseExplicitExclusions` unchanged.)

- [ ] **Step 8.4 — Run the test and confirm PASS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs`
Expected: PASS — old determinism / shape / immutability cases stay green; new threading + report cases pass.

- [ ] **Step 8.5 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs \
        skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs
git commit -m "feat(xf-retrieval): thread enriched sources through buildXfAuditorInputs"
```

---

## Task 9 — XF catalog reindex preflight (I/O edge helper)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs`

- [ ] **Step 9.1 — Write failing tests for the preflight wrapper**

Create `skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

const REPO_ROOT = resolve(import.meta.dirname, '../../../..')

describe('reindexXfCatalog — success path', () => {
  let kb
  beforeEach(() => {
    kb = mkdtempSync(join(tmpdir(), 'xf-preflight-ok-'))
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'ok.md'),
      '---\ntype: cross_functional\npattern_id: ok\ntitle: OK\nstatus: draft\ntier: edge\napplies_to_keywords: [foo]\napplies_when: feature has X\nskip_if: never\nscenario_template: "Open <name>. Expect Y."\nplaceholders: [name]\nacceptance_invariants: [Y]\ntarget_category: Regression\n---\nbody')
  })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('returns ok: true when reindex succeeds', async () => {
    const r = await reindexXfCatalog({ knowledgeDir: kb, repoRoot: REPO_ROOT, timeoutMs: 30_000 })
    expect(r.ok).toBe(true)
    expect(existsSync(join(kb, '_catalog.json'))).toBe(true)
  })
})

describe('reindexXfCatalog — failure path', () => {
  it('returns ok: false with command, exit code, and stderr excerpt when knowledge dir is missing', async () => {
    const missing = '/no/such/dir/should/not/exist'
    const r = await reindexXfCatalog({ knowledgeDir: missing, repoRoot: REPO_ROOT, timeoutMs: 10_000 })
    expect(r.ok).toBe(false)
    expect(r.command).toContain('cmd-reindex.mjs')
    expect(typeof r.exitCode).toBe('number')
    expect(typeof r.stderrExcerpt).toBe('string')
  })
})
```

- [ ] **Step 9.2 — Run and confirm fail (module does not exist)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs`
Expected: FAIL with `Failed to resolve import`.

- [ ] **Step 9.3 — Implement `xfCatalogPreflight.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs`:

```js
// I/O edge helper: spawn `node cmd-reindex.mjs <knowledgeDir>` synchronously
// with a hard timeout. Returns ok=true / ok=false with safe excerpts. Pure
// inputs (paths, timeoutMs) → object return; never throws to the caller.

import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const STDERR_EXCERPT_MAX = 2_000
const STDOUT_EXCERPT_MAX = 2_000

/**
 * @param {{ knowledgeDir: string, repoRoot: string, timeoutMs?: number }} opts
 * @returns {Promise<
 *   | { ok: true, command: string, exitCode: number, stdoutExcerpt: string }
 *   | { ok: false, command: string, exitCode: number|null, stderrExcerpt: string, stdoutExcerpt: string }
 * >}
 */
export async function reindexXfCatalog({ knowledgeDir, repoRoot, timeoutMs = 60_000 }) {
  const scriptPath = resolve(repoRoot, 'skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs')
  const command = `node ${scriptPath} ${knowledgeDir}`
  const r = spawnSync(process.execPath, [scriptPath, knowledgeDir], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: timeoutMs,
  })
  const stderrExcerpt = String(r.stderr || '').slice(0, STDERR_EXCERPT_MAX)
  const stdoutExcerpt = String(r.stdout || '').slice(0, STDOUT_EXCERPT_MAX)
  if (r.error || r.status !== 0 || r.signal) {
    const exitCode = r.status ?? null
    return { ok: false, command, exitCode, stderrExcerpt, stdoutExcerpt }
  }
  return { ok: true, command, exitCode: 0, stdoutExcerpt }
}
```

- [ ] **Step 9.4 — Run and confirm PASS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs`
Expected: PASS (both success and failure cases).

- [ ] **Step 9.5 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs \
        skills/qa-plan-orchestrator/scripts/test/xfCatalogPreflight.test.mjs
git commit -m "feat(xf-retrieval): add xfCatalogPreflight wrapper for cmd-reindex"
```

---

## Task 10 — `buildXfAuditorPrompt` accepts projected reservoir entries (doc-only widening)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`

- [ ] **Step 10.1 — Add a failing test that verifies a projected entry round-trips through the prompt** (spec red test #9)

Append to `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`:

```js
import { projectXfReservoirArticle } from '../../../strategy-knowledge/scripts/lib/xfReservoirProjection.mjs'

describe('buildXfAuditorPrompt — accepts projected reservoir entries (spec red test #9)', () => {
  it('embeds an auditor-ready projected entry verbatim in the xf_reservoir JSON block', () => {
    const projected = projectXfReservoirArticle({
      slug: 'xf_pat',
      title: 'P',
      body: `---
pattern_id: xf_pat
title: P
status: draft
tier: edge
applies_to_keywords: [foo, bar]
applies_when: feature has X
skip_if: feature is read-only
target_category: Regression
placeholders: [name]
scenario_template: "Open <name>. Expect Y."
acceptance_invariants: [Y]
priority_hint: P1
---
body`,
    })
    expect(projected.error).toBe(null)
    const prompt = buildXfAuditorPrompt({
      ...FIXTURE,
      reservoir: [projected.entry],
    })
    expect(prompt).toContain('"pattern_id": "xf_pat"')
    expect(prompt).toContain('"target_category": "Regression / Known Risks"')
    expect(prompt).toContain('"scenario_template":')
  })
})
```

- [ ] **Step 10.2 — Run the test and confirm PASS (no code change needed yet; this just pins the contract)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`
Expected: PASS — because `buildXfAuditorPrompt` already JSON-serializes whatever reservoir array it receives.

- [ ] **Step 10.3 — Widen the prompt module's docstring to name the projection contract** (cosmetic; no behavior change)

In `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs`, update the file-header comment to add a single line:

```js
// reservoir entries are expected to come from skills/strategy-knowledge/scripts/lib/
// xfReservoirProjection.mjs (auditor-ready shape: pattern_id, target_category,
// scenario_template, normalized applies_to_keywords, etc.).
```

- [ ] **Step 10.4 — Re-run prompt tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`
Expected: PASS.

- [ ] **Step 10.5 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs \
        skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs
git commit -m "docs(xf-retrieval): name projection contract in buildXfAuditorPrompt"
```

---

## Task 11 — Wire reindex preflight, enriched inputs, projection, and debug artifact into `runPhase4_5`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs`

- [ ] **Step 11.1 — Write failing test: default-on path no longer short-circuits on unset env** (spec red test #10)

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))
vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn() }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-defon-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — default-on retrieval (spec red test #10)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    delete process.env.FQPO_XF_AUDIT_ENABLED
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    reindexXfCatalog.mockClear()
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('with unset FQPO_XF_AUDIT_ENABLED, calls reindex AND retrieval (does NOT short-circuit)', async () => {
    await runPhase4_5('B-1', runDir)
    expect(reindexXfCatalog).toHaveBeenCalled()
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(true)
  })
})
```

- [ ] **Step 11.2 — Write failing test: reindex failure path** (spec red test #21, plus spec acceptance "Reindex failure is fail-visible")

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(() => { throw new Error('retrieval must not be called when preflight fails') }),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on reindex failure') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-reindex-fail-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-2', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — reindex failure (spec red test #21)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    delete process.env.FQPO_XF_RESERVOIR_OPTIONAL
    reindexXfCatalog.mockClear()
    reindexXfCatalog.mockResolvedValueOnce({
      ok: false, command: 'node cmd-reindex.mjs /bad', exitCode: 1,
      stderrExcerpt: 'Cannot read knowledge dir', stdoutExcerpt: '',
    })
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes reservoir_status: failed with source catalog_reindex_failed and does NOT dispatch (red #21)', async () => {
    await runPhase4_5('B-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('catalog_reindex_failed')
    expect(audit.reservoir_failure.message).toContain('cmd-reindex.mjs')
    expect(audit.reservoir_failure.message).toContain('exit')
  })

  it('FQPO_XF_RESERVOIR_OPTIONAL=1 does NOT downgrade a reindex failure (red #21 second clause)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    reindexXfCatalog.mockClear()
    reindexXfCatalog.mockResolvedValueOnce({
      ok: false, command: 'node cmd-reindex.mjs /bad', exitCode: 1,
      stderrExcerpt: 'boom', stdoutExcerpt: '',
    })
    await runPhase4_5('B-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('catalog_reindex_failed')
  })
})
```

- [ ] **Step 11.3 — Write failing test: malformed selected article projection failure** (spec red test #13)

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({
    articles: [{
      slug: 'xf_bad_pattern',
      title: 'Bad',
      type: 'cross_functional',
      tags: [],
      status: 'draft',
      score: 1,
      matchedTerms: [],
      body: '---\npattern_id: xf_bad_pattern\ntitle: Bad\ntarget_category: WhoKnows\napplies_when: x\nscenario_template: "tpl"\napplies_to_keywords: [foo]\n---\nbody',
    }],
    rejectedArticles: [], warnings: [], status: 'ok',
  })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on projection-invalid') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-proj-bad-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-3', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — projection-invalid selected article (spec red test #13, spec red test #19)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes reservoir_status: failed with PARSE_ERROR + reservoir_projection_invalid source (red #13)', async () => {
    await runPhase4_5('B-3', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PARSE_ERROR')
    expect(audit.reservoir_failure.source).toBe('reservoir_projection_invalid')
    expect(audit.reservoir_failure.message).toContain('xf_bad_pattern')
    expect(audit.reservoir_failure.message).toContain('unknown target_category')
  })

  it('does NOT downgrade projection-invalid even with FQPO_XF_RESERVOIR_OPTIONAL=1 (red #19)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    await runPhase4_5('B-3', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('reservoir_projection_invalid')
  })
})
```

- [ ] **Step 11.4 — Write failing test: `xf_feature_keyword_bag.json` is written** (spec red test #12)

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn() }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-bag-art-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\nbody\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: 'B-4',
    current_phase: 'phase_4b_top_category_draft', phase4b_round: 1,
    jira_labels: ['Personal-View'], jira_components: ['BCDA'],
    feature_summary: 'Convert shortcut', feature_description: 'click and save',
  }, null, 2))
  return dir
}

describe('runPhase4_5 — xf_feature_keyword_bag.json (spec red test #12)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes xf_feature_keyword_bag.json with per-source token_count_before_dedupe (red #12)', async () => {
    await runPhase4_5('B-4', runDir)
    const bagPath = join(runDir, 'xf_feature_keyword_bag.json')
    expect(existsSync(bagPath)).toBe(true)
    const bag = JSON.parse(readFileSync(bagPath, 'utf8'))
    expect(bag.schema_version).toBe(1)
    expect(bag.feature_key).toBe('B-4')
    expect(Array.isArray(bag.keywords)).toBe(true)
    expect(bag.keyword_count).toBe(bag.keywords.length)
    expect(bag.sources_used.map(s => s.source)).toEqual([
      'jira_labels', 'jira_components', 'source_family_analysis',
      'feature_summary', 'feature_description', 'phase4b_draft', 'coverage_ledger',
    ])
    for (const s of bag.sources_used) {
      expect(typeof s.token_count_before_dedupe).toBe('number')
    }
  })
})
```

- [ ] **Step 11.5 — Update the existing `runPhase4_5.disabled.test.mjs`** (the "unset" case now means enabled, so the test contract for unset must move)

Edit `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs` — replace the body with:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(() => { throw new Error('preflight must not be called when audit is disabled') }),
}))

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-disabled-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCDA-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1 }, null, 2))
  return dir
}

describe('runPhase4_5 — disabled path (AC-T-14, AC-WIRE-4, AC-ENV-5, spec § Default-On Audit)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('FQPO_XF_AUDIT_ENABLED=false → no XF artifacts, no draft modification', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_audit_summary.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_injections.md'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_feature_keyword_bag.json'))).toBe(false)
  })

  it('FQPO_XF_AUDIT_ENABLED=true + FQPO_XF_AUDIT_DISABLED_BY_CLI=true → no-op', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = 'true'
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
  })

  it('advances state.task.current_phase even on no-op', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    await runPhase4_5('BCDA-1', runDir)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.current_phase).toBe('phase_4_5_xf_audit')
  })

  it('AC-ENV-5: cost_events.jsonl is NOT written when XF audit is explicitly disabled', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'cost_events.jsonl'))).toBe(false)
  })
})
```

- [ ] **Step 11.6 — Update the existing `runPhase4_5.empty.test.mjs` to stub the preflight**

In `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`, immediately after the existing `vi.mock('../../../../lib/wiki-retrieval.mjs', ...)` block, add:

```js
vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
```

- [ ] **Step 11.7 — Update the existing `runPhase4_5.reservoirFailure.test.mjs` to stub the preflight**

Same edit in `runPhase4_5.reservoirFailure.test.mjs` — add the preflight `vi.mock` line at the top before the imports.

- [ ] **Step 11.8 — Run all the failing tests to confirm they fail** (red phase before implementation)

Run:
```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs
```
Expected: FAIL — `runPhase4_5` does not yet call `reindexXfCatalog`, does not project articles, does not write `xf_feature_keyword_bag.json`.

- [ ] **Step 11.9 — Modify `runPhase4_5.mjs` to: call preflight after env gate; write keyword-bag artifact; project articles; emit reindex failure + projection-invalid envelopes**

Apply the following changes to `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`:

(a) Update imports at top of the file:

```js
import { reindexXfCatalog } from './xfCatalogPreflight.mjs'
import { projectXfReservoirArticles } from '../../../strategy-knowledge/scripts/lib/xfReservoirProjection.mjs'
import { dirname, resolve } from 'node:path'
```

(b) Right after the existing disabled-gate `if (!isXfAuditEnabled(...))` early return (around line 48), insert the preflight block. It runs BEFORE retrieving `loadRelevantKnowledge`:

```js
// Catalog reindex preflight (ADR-0008). Runs only when audit is enabled.
const repoRoot = resolve(dirname(new URL(import.meta.url).pathname), '../../../..')
const knowledgeDir = process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')
const preflight = await reindexXfCatalog({ knowledgeDir, repoRoot, timeoutMs: 60_000 })
if (!preflight.ok) {
  const message = `catalog reindex failed: ${preflight.command} exit ${preflight.exitCode}; stderr: ${preflight.stderrExcerpt.slice(0, 500)}`
  const failure = {
    category: 'PROGRAMMING_ERROR',
    message,
    source: 'catalog_reindex_failed',
  }
  // FQPO_XF_RESERVOIR_OPTIONAL=1 must NOT downgrade reindex failure (ADR-0008).
  return await emitEmptyReservoir({
    featureId, runDir, draftMarkdown: await readFile(await resolvePreviousDraftPath(task, runDir, 'phase4_5'), 'utf8'),
    state,
    reservoirStatus: 'failed',
    reservoirFailure: failure,
    warnings: [message],
    startedAt,
  })
}
```

(c) After building `featureContextBundle`, write the keyword-bag artifact (red #12 contract):

```js
await writeJsonAtomic(join(runDir, 'xf_feature_keyword_bag.json'), {
  schema_version: 1,
  feature_key: featureId,
  sources_used: featureContextBundle.feature_keyword_bag_report.sources_used,
  keywords: featureContextBundle.feature_keyword_bag_report.keywords,
  keyword_count: featureContextBundle.feature_keyword_bag_report.keyword_count,
})
```

(d) After `safeReservoirRetrieve` returns AND the empty-or-failed branch did not short-circuit (i.e. we have articles), project them:

```js
const projection = projectXfReservoirArticles(reservoirResult.articles)
if (projection.errors.length > 0) {
  // FQPO_XF_RESERVOIR_OPTIONAL must NOT downgrade projection-invalid (ADR-0006).
  const message = `selected XF article ${projection.errors.join('; ')}`
  const failure = {
    category: 'PARSE_ERROR',
    message,
    source: 'reservoir_projection_invalid',
  }
  return await emitEmptyReservoir({
    featureId, runDir, draftMarkdown, state,
    reservoirStatus: 'failed',
    reservoirFailure: failure,
    warnings: [message],
    startedAt,
  })
}
const projectedReservoir = projection.entries
```

(e) Replace the existing `reservoir: reservoirResult.articles` reference inside the `buildXfAuditorPrompt({...})` call with `reservoir: projectedReservoir`.

(f) Also pass enriched fields to `buildXfAuditorInputs` — replace the existing call's argument object with:

```js
const featureContextBundle = buildXfAuditorInputs({
  issueKey: featureId,
  jiraSummary: task.feature_summary || '',
  jiraDescription: task.feature_description || '',
  jiraLabels: task.jira_labels || [],
  jiraComponents: task.jira_components || [],
  draftMarkdown,
  coverageLedgerText: await readOptionalFile(join(runDir, 'context', `coverage_ledger_${featureId}.md`)),
  priorXfAuditJson: priorXfAuditRaw,
  phase1Keywords: await readOptionalFile(join(runDir, 'context', `source_family_analysis_${featureId}.md`)),
})
```

(This is essentially unchanged from current — but the called helper now consumes the additional sources internally.)

- [ ] **Step 11.10 — Run the failing tests; confirm PASS**

Run:
```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs
```
Expected: PASS for all 7 files.

- [ ] **Step 11.11 — Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.defaultOn.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reindexFailure.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs
git commit -m "feat(xf-retrieval): wire reindex preflight, projection, keyword-bag artifact into runPhase4_5"
```

---

## Task 12 — SKILL.md + `.env.example` documentation

**Files:**
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Verify: `.env.example` (already in the right shape; only confirm)

- [ ] **Step 12.1 — Add a Phase 4.5 default-on documentation block to SKILL.md**

In `skills/qa-plan-orchestrator/SKILL.md`, insert a new section directly above `## Required Environment Variables`:

```markdown
## Phase 4.5 XF Audit Defaults

Phase 4.5 (cross-functional audit) runs by default for every QA plan run:

- **Default-on.** With `FQPO_XF_AUDIT_ENABLED` unset, Phase 4.5 reindexes the
  knowledge catalog, retrieves cross-functional patterns from
  `knowledge/cross_functional/`, projects them into auditor-ready reservoir
  entries, and dispatches `qa-xf-auditor`.
- **One-shot opt-out:** `--no-xf-audit` disables Phase 4.5 for a single run
  (sets `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`).
- **Global opt-out:** `FQPO_XF_AUDIT_ENABLED=false` disables Phase 4.5 across
  all runs.
- **Bootstrap escape hatch:** `FQPO_XF_RESERVOIR_OPTIONAL=1` downgrades
  *missing/unavailable* knowledge setup to empty-reservoir behavior. It does
  **not** downgrade reindex failures or projection-invalid selected articles —
  those still emit `reservoir_status: failed` with a named slug and reason.

Each enabled run writes the debug artifact `xf_feature_keyword_bag.json` to
the run directory, listing the per-source character counts and token counts
that fed the deterministic token-bag retrieval.
```

- [ ] **Step 12.2 — Verify `.env.example` matches spec text**

Open `.env.example` and confirm the trailing block (lines 73-79) reads exactly:

```bash
# -- qa-plan-orchestrator XF Audit (Phase 4.5) -------------------------------
# XF audit is enabled by default. It retrieves the XF reservoir via
# strategy-knowledge and dispatches qa-xf-auditor to inject [XF-<pattern_id>]
# scenarios into the plan draft.
#
# Uncomment to disable globally.
# FQPO_XF_AUDIT_ENABLED=false
```

If this exact block is already present (per the prior `74aee115 docs: persist normalized xf catalog fields` commit and friends), no edit is needed. If not, replace lines 73-79 with the above.

- [ ] **Step 12.3 — Commit**

```bash
git add skills/qa-plan-orchestrator/SKILL.md .env.example
git commit -m "docs(xf-retrieval): document Phase 4.5 default-on + bootstrap escape hatch"
```

---

## Task 13 — Regenerate `knowledge/_catalog.json` and run full suite

**Files:**
- Regenerate: `knowledge/_catalog.json`, `knowledge/_index.md`

- [ ] **Step 13.1 — Regenerate the catalog so checked-in catalog data matches the updated normalization contract**

Run from the repo root: `bash skills/strategy-knowledge/scripts/run.sh reindex`
Expected: STDOUT line like `Indexed 34 articles (... 34 cross_functional). 0 warnings.` Catalog file now contains `applies_to_keywords` arrays derived from `applies_to_feature_keywords` for every legacy XF article.

- [ ] **Step 13.2 — Run the focused test list verbatim from the spec**

Run:
```bash
npx vitest run \
  skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs \
  skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs \
  skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs \
  skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs
```
Expected: ALL PASS.

- [ ] **Step 13.3 — Run the full test suite**

Run: `npm test`
Expected: ALL PASS. Investigate and fix any regression before committing.

- [ ] **Step 13.4 — Commit the regenerated catalog**

```bash
git add knowledge/_catalog.json knowledge/_index.md
git commit -m "chore(xf-retrieval): regenerate knowledge catalog with derived applies_to_keywords"
```

---

## Acceptance traceability

| Spec acceptance criterion | Implementing step(s) |
| --- | --- |
| With no `FQPO_XF_AUDIT_ENABLED` set, Phase 4.5 attempts XF reservoir retrieval. | Task 6 (env flip) + Task 11.1 (defaultOn test) + Task 11.9 (preflight+retrieval no longer short-circuit) |
| `--no-xf-audit` still skips Phase 4.5 audit work. | Task 11.5 (disabled test kept + asserts `xf_audit.json` absent for CLI override) + unchanged run.sh wiring |
| Enabled Phase 4.5 runs `strategy-knowledge reindex` before reading `knowledge/_catalog.json`. | Task 9 (preflight helper) + Task 11.9b (call site after env gate) + Task 11.1 (defaultOn test asserts reindex called) |
| Reindex failure is fail-visible and is never downgraded by `FQPO_XF_RESERVOIR_OPTIONAL=1`. | Task 11.2 (reindexFailure test, both env states) + Task 11.9b (failure branch ignores optional flag) |
| Current `knowledge/cross_functional` articles that use `applies_to_feature_keywords` become retrievable. | Task 1 (normalizer) + Task 2 (catalogBuilder uses it) + Task 13.1 (regenerate catalog) + Task 3.2 (theme/button probes) |
| Reindex persists normalized XF retrieval fields in `knowledge/_catalog.json`, including derived `applies_to_keywords`. | Task 2 + Task 13.1 |
| Button/theme/dropdown retrieval probes return expected XF article slugs. | Task 3.2 (three probe tests) + Task 13.1 |
| Conflict probe proves canonical `applies_to_keywords` wins over `applies_to_feature_keywords` when both fields are present. | Task 3.1 (synthetic fixture) + Task 3.2 (conflict probe test) + Task 2.1 (canonical-wins unit test) |
| Retrieved reservoir entries include auditor-required fields, not just generic wiki metadata. | Task 4 (projection helper) + Task 11.9d (call projection on retrieved articles) + Task 11.9e (pass projected reservoir into prompt) |
| Invalid selected XF article data fails visibly with a named slug and reason, even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set. | Task 11.3 (projectionInvalid test, both env states) + Task 11.9d (projection-error branch ignores optional flag) |
| `xf_feature_keyword_bag.json` is written during Phase 4.5 when audit is enabled, including per-source `token_count_before_dedupe`. | Task 7 (per-source report) + Task 11.4 (keywordBagArtifact test) + Task 11.9c (artifact write) |
| Existing empty-reservoir and reservoir-failure behavior remains covered by tests. | Task 11.6 + Task 11.7 (existing empty + reservoirFailure tests kept + extended with preflight stub) |
| `knowledge/_catalog.json` is regenerated after implementation so checked-in catalog data matches the updated corpus contract. | Task 13.1 + Task 13.4 |

---

## Spec red test → step traceability

| Spec red test | Step |
| --- | --- |
| #1 `isXfAuditEnabled({})` returns true | Task 6.1 / 6.3 |
| #2 `isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })` returns false | Task 6.1 / 6.3 |
| #3 Catalog derives `applies_to_keywords` from `applies_to_feature_keywords` | Task 2.1 (first new it) + Task 2.3 |
| #4 `loadRelevantKnowledge` uses catalog-normalized field | Task 3.2 (red #4 case) + Task 2.3 |
| #5 Catalog keeps canonical authoritative when both present | Task 2.1 (canonical-wins it) + Task 3.1 (fixture) + Task 3.2 (conflict probe) |
| #6 Corpus health fails XF article without usable keyword source | Task 5.1 (it: "usable retrieval keyword source") |
| #7 Button/theme/dropdown probes return expected slugs | Task 3.2 (three probe its) |
| #8 Projection returns pattern_id / target_category / scenario_template / normalized keywords | Task 4.1 + Task 4.3 |
| #9 Projected article builds the auditor prompt and validates a matching verdict | Task 10.1 (prompt round-trip) + Task 11.9e |
| #10 Phase 4.5 with unset env does not skip before retrieval | Task 11.1 |
| #11 `buildFeatureKeywordBag` includes summary/description/draft/ledger terms | Task 7.1 (first new it) + Task 7.3 |
| #12 Phase 4.5 writes `xf_feature_keyword_bag.json` with `token_count_before_dedupe` | Task 11.4 + Task 11.9c |
| #13 Malformed selected XF article writes reservoir_status: failed; no dispatch; not downgraded by optional flag | Task 11.3 |
| #14 Projection preserves `tier: core` / `tier: edge` and defaults `minimum_keyword_overlap: 2` | Task 4.1 (tier-defaults describe block) |
| #15 Projection normalizes Regression / UI / Functional / Error / Export aliases | Task 4.1 (target_category describe block) + Task 1.1 (normalizeTargetCategory it) |
| #16 Corpus health fails unknown target category aliases | Task 5.1 (it: "known target_category") |
| #17 Corpus health validates draft + published, skips deprecated, ignores `_*.md` | Task 5.1 (it: "skips deprecated and template files") |
| #18 Corpus health + projection fail cross-cut AC with empty/missing `acceptance_invariants` | Task 4.1 (cross-cut AC describe block) + Task 5.1 (it: "passes the full projection contract") |
| #19 `FQPO_XF_RESERVOIR_OPTIONAL=1` does not downgrade projection-invalid | Task 11.3 (it: "does NOT downgrade ... with FQPO_XF_RESERVOIR_OPTIONAL=1") |
| #20 Phase 4.5 invokes `strategy-knowledge reindex` before retrieval when enabled | Task 11.1 (asserts `reindexXfCatalog` called) + Task 11.9b |
| #21 Reindex failure writes reservoir_status: failed + source `catalog_reindex_failed`; no dispatch; not downgraded by optional flag | Task 11.2 (both its) + Task 11.9b |

---

## Verification commands

```bash
# (1) Focused tests verbatim from the spec
npx vitest run \
  skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs \
  skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs \
  skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs \
  skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs

# (2) Full repository test suite
npm test

# (3) Regenerate the catalog so checked-in catalog data matches the updated contract
bash skills/strategy-knowledge/scripts/run.sh reindex
# (Underlying entry point: node skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs <knowledge-dir>)
```

---

## Out of scope (do not touch)

From the spec's Non-Goals + Implementation Boundaries:

- Redesigning the entire `strategy-knowledge` wiki.
- Replacing deterministic token-bag retrieval with LLM search.
- Automatically promoting draft XF articles to published.
- Rewriting unrelated domain or operational wiki retrieval behavior.
- Changing Phase 5a, Phase 5b, or Phase 6 review semantics except where they consume the Phase 4.5 draft output.
- **Avoid** touching unrelated skills, notification clients, source-family agents, or Phase 5 review/refactor logic.
