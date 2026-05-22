# Item 002 plan — strategy-knowledge XF retrieval flags

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the deterministic XF retrieval surface — five new `retrieve` flags (`--type`, `--exclude-type`, `--keywords`, `--min-overlap`, `--include-universal`) plus the token-bag overlap engine they drive — without changing the behavior of any existing `retrieve --query` invocation and without touching the item-001 catalog-entry `content_hash` invariant for two-type knowledge trees.

**Architecture:** One new zero-dependency pure helper module (`tokenBagOverlap.mjs`); one new sibling helper (`xfReservoirFilter.mjs`) that keeps `wikiRetrieval.mjs` under the 200-line soft target; additive entry-shape fields on `catalogBuilder.mjs` (omitted when source frontmatter lacks them, to preserve byte-stable JSON for trees with no XF content); enum-validated flag-parsing additions in `cmd-retrieve.mjs`. Every new behavior is opt-in via flag — backward compatibility is the central invariant.

**Tech Stack:** Node 22 ESM, vitest, `node:fs` / `node:path` / `node:child_process` / `node:os` / `node:url`. No external runtime deps. Reuses the item-001 exports `ARTICLE_TYPES` and `isValidArticleType` from `articleFrontmatter.mjs`.

**Backlog item:** 002 of 5 — see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md), [002-spec](002-spec.md).

---

## 0. Decisions resolved upfront

These three open questions from spec §6 are pre-decided so the impl agent does NOT re-litigate them.

- **OQ-1 → `--min-overlap` defaults to `1` for ALL cases at the CLI.** Reasoning: this matches the spec §6 OQ-1 recommendation verbatim — "default to `1` at the CLI for the general case (permissive — useful for ad-hoc operator queries), let `--type cross_functional --keywords` callers (item 004) pass `--min-overlap 2` explicitly". Simpler rule, no context-sensitive branching, no surprises for ad-hoc operators. The source spec §6.2 example call already passes `--min-overlap 2` explicitly, so its behaviour is unchanged. Per-article `minimum_keyword_overlap` still acts as a stricter floor via `Math.max(opts.minOverlap, entry.minimum_keyword_overlap ?? 0)` in `xfReservoirFilter.mjs`, giving article authors the ultimate knob. AC-CR-6 records both routes as acceptable; this plan picks the recommendation.
- **OQ-2 → `tokenize()` accepts `string`, `string[]`, AND `Set<string>` inputs.** Reasoning: trivial extension of AC-TB-2 (which already accepts arrays); removes a footgun where QPO (item 004) passes `[...labels, ...components]` and gets surprising behavior; keeps `tokenize` the single source of truth — `wikiRetrieval.mjs` and `xfReservoirFilter.mjs` always pass through the helper rather than each accepting multiple input types. Spec AC-WR-1 covers `string` + `Set<string>` on the engine side; this extension is on the helper side and rides through transparently. For a `Set<string>` input, the helper returns a new Set with the same membership after re-tokenizing (so a caller passing `Set(['Personal-View'])` gets back `Set(['personal', 'view'])` — consistent with the array path).
- **OQ-3 → Item 002 provides BOTH the CLI flag surface (`--exclude-type`) AND the programmatic `opts.excludeType` surface; item 004 picks one.** Reasoning: spec AC-CR-4 and AC-WR-2 already require both surfaces — this decision is just a restatement that item 002 must NOT prematurely couple the two by, e.g., making `--exclude-type` the only path. Both surfaces are wired and tested in this plan.

---

## 1. Pre-implementation reads

Before touching any file, the impl agent reads — each exactly once, top to bottom:

1. **`docs/2026-05-21-xf-augmentation/items/002-spec.md`** — the AC-numbered contract. Every step below maps back to an AC ID; the AC matrix in §4 below is exhaustive.
2. **`docs/2026-05-21-xf-augmentation/items/001-spec.md` (§AC-CB-4 specifically) and `001-plan.md` (§4 matrix row "AC-CB-4")** — for the catalog-entry content_hash invariant that item 002 must preserve. The invariant is: a tree containing only `domain/` + `operational/` content produces a `content_hash` byte-identical to the post-001 value.
3. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §6.2 (lines 349-365), §6.7 (lines 462-475), §8.1 (lines 590-601)** — for the exact retrieval call shape the QPO Phase 4.5 surface uses, the "empty reservoir is a valid first-class outcome" rule, and the deterministic-token-bag-no-LLM contract.
4. **`docs/adr/0002-deterministic-token-bag-retrieval-for-xf-patterns.md`** — confirms the token-bag rule: lowercased, alphanumeric-split, set-intersection cardinality, universal-tier bypass on `applies_to_keywords: []`, no LLM at retrieval layer.
5. **`skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` (lines 152-167 specifically)** — confirm `ARTICLE_TYPES` is exported as `Object.freeze(['domain', 'operational', 'cross_functional'])` and `isValidArticleType` is the pure predicate to reuse. DO NOT modify this file.
6. **`skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` (lines 49-83 specifically — the entry-emission block at line 71)** — note the existing entry shape (`slug`, `title`, `type`, `tags`, `status`, `search_text`, `body_path`, `created_at`, `updated_at`, `source`). The three new optional fields must be APPENDED after `source` only when present in the source frontmatter (omitted otherwise to preserve byte-stable JSON for two-type trees per AC-CB-2 (002)). Note also the slug-collision warning pass at lines 86-99 — leave it alone.
7. **`skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (all 71 lines)** — note the arg-parse loop at lines 34-39 (the new flags slot in there with the same `args[i] === '--flag' && args[i + 1]` pattern); the early-exit at line 41 (`if (!query)` — replaced with the new multi-input gate per AC-CR-9); the `retrieve(...)` call at line 48 (this is where `keywords`, `excludeType`, `minOverlap`, `includeUniversal` are passed through into `opts`).
8. **`skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` (all 231 lines)** — note the eligibility filter at lines 102-106 (extend with `excludeType`); the empty-query fallback at lines 118-120 (where the token-bag filter's score-1 convention lives); the telemetry call at lines 160 + 219-231 (extend to record `mode`). The new token-bag filter branch is extracted into `xfReservoirFilter.mjs` to keep this file under 200 lines per AC-X-3.
9. **`skills/strategy-knowledge/scripts/run.sh` (lines 54-56 specifically)** — confirm the line `node "$SCRIPT_DIR/lib/cmd-retrieve.mjs" "$KNOWLEDGE_DIR" "$@"` already forwards every flag transparently. No edits to this file (AC-SH-1 is an explicit non-change).
10. **`skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs` (lines 1-30)** — establishes the `mkdtempSync` + `seedCatalog` helper pattern reused throughout the new `wikiRetrieval.xf.test.mjs`.
11. **`skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs` (lines 1-40)** — establishes the `spawnSync(process.execPath, [CMD, ...args])` subprocess-smoke pattern reused in the new `cmd-retrieve.test.mjs`.
12. **`CLAUDE.md` at repo root** — re-read the FP-style, TDD, test location (`skills/<name>/scripts/test/`), and mocking-discipline sections.

---

## 2. Numbered execution steps

Strict ordering: 2.1 (TDD red phase — write all four new test files first and confirm they fail on the new behavior while the existing suite stays green) lands before any production code in 2.2-2.5. 2.6 is the final green-phase verification.

---

### Step 2.1: TDD red phase — author all four test files and confirm they fail

**Files (create only — no modifications to existing test files):**
- Create: `skills/strategy-knowledge/scripts/test/tokenBagOverlap.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs`

**Why all four at once:** the spec mandates TDD with no implementation before failing tests exist. Authoring all four test files in one commit, watching the run go red on the new assertions while the existing suite stays green, then implementing in 2.2-2.5 keeps the red→green boundary clean and visible in git history.

- [ ] **Step 2.1.1: Write `tokenBagOverlap.test.mjs`** covering AC-TB-1..6 + AC-T-1.

```javascript
// skills/strategy-knowledge/scripts/test/tokenBagOverlap.test.mjs
import { describe, it, expect } from 'vitest'
import { tokenize, countOverlap } from '../lib/tokenBagOverlap.mjs'

describe('tokenBagOverlap.tokenize (AC-TB-1..3, AC-T-1)', () => {
  it('lowercases, splits on non-alphanumeric ASCII, dedupes into a Set', () => {
    // ADR-0002 worked example
    const out = tokenize('Personal-View, dark_mode iOS!')
    expect(out instanceof Set).toBe(true)
    expect(Array.from(out).sort()).toEqual(['dark', 'ios', 'mode', 'personal', 'view'])
  })

  it('accepts an array of strings and joins on whitespace before splitting', () => {
    const out = tokenize(['Personal-View', 'dark_mode', 'iOS!'])
    expect(Array.from(out).sort()).toEqual(['dark', 'ios', 'mode', 'personal', 'view'])
  })

  it('accepts a Set<string> and re-tokenizes its members consistently (OQ-2 extension)', () => {
    const out = tokenize(new Set(['Personal-View', 'dark_mode']))
    expect(Array.from(out).sort()).toEqual(['dark', 'mode', 'personal', 'view'])
  })

  it('returns an empty Set for undefined, null, empty string, and empty array (AC-TB-3)', () => {
    expect(tokenize(undefined).size).toBe(0)
    expect(tokenize(null).size).toBe(0)
    expect(tokenize('').size).toBe(0)
    expect(tokenize([]).size).toBe(0)
  })

  it('filters out empty tokens produced by consecutive separators', () => {
    const out = tokenize('foo---bar')
    expect(Array.from(out).sort()).toEqual(['bar', 'foo'])
  })

  it('strips multi-byte / non-ASCII characters via the ASCII-only regex (AC-TB-2 design)', () => {
    // The regex /[^a-z0-9]+/ is ASCII-only by design — multi-byte chars round-trip to empty
    const out = tokenize('café 日本 test')
    expect(Array.from(out).sort()).toEqual(['caf', 'test'])
  })

  it('produces byte-identical output across repeated calls (AC-TB-6 determinism)', () => {
    const a = Array.from(tokenize('Personal-View dark_mode iOS')).sort()
    const b = Array.from(tokenize('Personal-View dark_mode iOS')).sort()
    expect(a).toEqual(b)
  })
})

describe('tokenBagOverlap.countOverlap (AC-TB-4..6)', () => {
  it('returns the cardinality of the set-intersection (not multiset) (AC-TB-4)', () => {
    const left = new Set(['a', 'b'])
    const right = new Set(['a', 'b']) // Sets dedupe — "right with duplicate a" is just Set(['a','b'])
    expect(countOverlap(left, right)).toBe(2)
  })

  it('returns 0 when there is no overlap', () => {
    expect(countOverlap(new Set(['a']), new Set(['b']))).toBe(0)
  })

  it('is commutative (AC-TB-5)', () => {
    const l = new Set(['a', 'b', 'c'])
    const r = new Set(['b', 'c', 'd'])
    expect(countOverlap(l, r)).toBe(countOverlap(r, l))
  })

  it('returns 0 for empty input on either side (AC-TB-5)', () => {
    expect(countOverlap(new Set(), new Set(['a']))).toBe(0)
    expect(countOverlap(new Set(['a']), new Set())).toBe(0)
    expect(countOverlap(new Set(), new Set())).toBe(0)
  })

  it('does not mutate either input Set (AC-TB-5 immutability)', () => {
    const l = new Set(['a', 'b'])
    const r = new Set(['b', 'c'])
    const lBefore = Array.from(l).sort()
    const rBefore = Array.from(r).sort()
    countOverlap(l, r)
    expect(Array.from(l).sort()).toEqual(lBefore)
    expect(Array.from(r).sort()).toEqual(rBefore)
  })

  it('produces deterministic output across repeated calls (AC-TB-6)', () => {
    const l = new Set(['x', 'y', 'z'])
    const r = new Set(['y', 'z', 'a'])
    const a = countOverlap(l, r)
    const b = countOverlap(l, r)
    expect(a).toBe(b)
    expect(a).toBe(2)
  })
})
```

- [ ] **Step 2.1.2: Write `catalogBuilder.xfFields.test.mjs`** covering AC-CB-1..3 (002) + AC-T-4.

```javascript
// skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCatalog } from '../lib/catalogBuilder.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'catalog-xf-fields-'))
}

describe('catalogBuilder XF fields (AC-CB-1 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('surfaces applies_to_keywords, tier, minimum_keyword_overlap on entries when present', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-1.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: Pat\n' +
      'tier: domain_tagged\n' +
      'applies_to_keywords: [foo, bar]\n' +
      'minimum_keyword_overlap: 2\n' +
      '---\nbody')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect(e.applies_to_keywords).toEqual(['foo', 'bar'])
    expect(e.tier).toBe('domain_tagged')
    expect(e.minimum_keyword_overlap).toBe(2)
    expect(warnings).toEqual([])
  })

  it('omits the three new fields entirely when the source frontmatter lacks them', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'a.md'),
      '---\ntype: domain\ntitle: A\n---\n')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect('applies_to_keywords' in e).toBe(false)
    expect('tier' in e).toBe(false)
    expect('minimum_keyword_overlap' in e).toBe(false)
  })

  it('warns and omits minimum_keyword_overlap when it is not a positive integer', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-bad.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: Bad\n' +
      'applies_to_keywords: [foo]\n' +
      'minimum_keyword_overlap: not_a_number\n' +
      '---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect('minimum_keyword_overlap' in e).toBe(false)
    expect(warnings.some(w => w.includes('cross_functional/pat-bad.md') && w.includes('minimum_keyword_overlap'))).toBe(true)
  })

  it('omits applies_to_keywords when frontmatter value is a non-array (defensive)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-bad-kw.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: BadKw\n' +
      'applies_to_keywords: "not_an_array"\n' +
      '---\n')
    const { catalog } = await buildCatalog(kb)
    expect('applies_to_keywords' in catalog.entries[0]).toBe(false)
  })
})

describe('catalogBuilder backward-compat content_hash invariant (AC-CB-2 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('produces byte-identical entries[] for a domain+operational-only tree before and after item 002', async () => {
    // This test is "synthetic two-type tree": no cross_functional/ dir on disk.
    // The entries[] JSON must be byte-identical to a snapshot taken from main before this item lands,
    // because the three new XF fields must be OMITTED (not present-with-null) when source frontmatter
    // lacks them — see AC-CB-2 (002).
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'operational'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\ntags: [t]\n---\nbody d')
    writeFileSync(join(kb, 'operational', 'o.md'),
      '---\ntype: operational\ntitle: O\ntags: [t]\n---\nbody o')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(2)
    // Assert no XF keys leaked onto either entry:
    for (const e of catalog.entries) {
      expect('applies_to_keywords' in e).toBe(false)
      expect('tier' in e).toBe(false)
      expect('minimum_keyword_overlap' in e).toBe(false)
    }
    // Determinism: re-run on the same tree → same hash.
    const { catalog: again } = await buildCatalog(kb)
    expect(again.content_hash).toBe(catalog.content_hash)
  })

  it('content_hash differs once a cross_functional article with XF fields is added', async () => {
    // Sanity check: when XF fields ARE present, they contribute to the hash.
    // This is the inverse of the omission rule and proves the additive contract works.
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\n---\n')
    const { catalog: noXf } = await buildCatalog(kb)

    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'xf.md'),
      '---\ntype: cross_functional\ntitle: X\napplies_to_keywords: [a]\ntier: domain_tagged\nminimum_keyword_overlap: 1\n---\n')
    const { catalog: withXf } = await buildCatalog(kb)
    expect(withXf.content_hash).not.toBe(noXf.content_hash)
  })
})

describe('catalogBuilder XF field order (AC-CB-3 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('appends XF fields after existing fields in the order applies_to_keywords, tier, minimum_keyword_overlap', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'order.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: O\n' +
      'tier: domain_tagged\n' +
      'applies_to_keywords: [a, b]\n' +
      'minimum_keyword_overlap: 2\n' +
      '---\n')
    const { catalog } = await buildCatalog(kb)
    const keys = Object.keys(catalog.entries[0])
    // existing prefix in established order
    expect(keys.slice(0, 10)).toEqual([
      'slug', 'title', 'type', 'tags', 'status',
      'search_text', 'body_path', 'created_at', 'updated_at', 'source',
    ])
    // new fields appended in the canonical order
    expect(keys.slice(10)).toEqual(['applies_to_keywords', 'tier', 'minimum_keyword_overlap'])
  })
})
```

- [ ] **Step 2.1.3: Write `wikiRetrieval.xf.test.mjs`** covering AC-WR-1..7 + AC-T-2.

```javascript
// skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../lib/wikiRetrieval.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'wiki-xf-retrieval-'))
}

// Synthetic XF tree per spec AC-T-2:
// universal: applies_to_keywords: [] (bypasses overlap)
// overlap-3: applies_to_keywords: [personal, view, dark, mode] → overlaps 'personal view dark' = 3 tokens
// overlap-1: applies_to_keywords: [random] → overlaps 'personal view dark' = 0 tokens (named for the test's threshold)
// strict-floor: applies_to_keywords: [view], minimum_keyword_overlap: 5 (stricter than CLI default)
function seedXfTree(kb) {
  mkdirSync(join(kb, 'cross_functional'), { recursive: true })
  writeFileSync(join(kb, 'cross_functional', 'universal.md'),
    '---\ntype: cross_functional\ntitle: Universal Pattern\nstatus: published\ntier: universal\napplies_to_keywords: []\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-3.md'),
    '---\ntype: cross_functional\ntitle: Overlap3\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [personal, view, dark, mode]\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-1.md'),
    '---\ntype: cross_functional\ntitle: Overlap1\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [random]\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'strict-floor.md'),
    '---\ntype: cross_functional\ntitle: Strict\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [view]\nminimum_keyword_overlap: 5\n---\nbody')
}

describe('wikiRetrieval — token-bag filter (AC-WR-1..5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('accepts opts.keywords as a string and runs the token-bag pipeline', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view dark',
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug).sort()
    expect(slugs).toEqual(['overlap-3', 'universal'])
  })

  it('accepts opts.keywords as a Set<string> directly', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: new Set(['personal', 'view', 'dark']),
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug).sort()
    expect(slugs).toEqual(['overlap-3', 'universal'])
  })

  it('drops the overlap-1 article below the min-overlap floor', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view dark',
      minOverlap: 2,
      includeUniversal: false,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).not.toContain('overlap-1')
    expect(slugs).not.toContain('universal') // includeUniversal: false
    expect(slugs).toContain('overlap-3')
  })

  it('honors per-article minimum_keyword_overlap as a stricter floor (AC-WR-3 Math.max)', async () => {
    seedXfTree(kb)
    // CLI minOverlap=1; strict-floor has minimum_keyword_overlap: 5 in frontmatter.
    // Even though 'view' would overlap by 1 with --keywords 'view', the per-article
    // floor of 5 dominates → strict-floor drops.
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    expect(res.articles.map(a => a.slug)).not.toContain('strict-floor')
  })

  it('AC-WR-2: opts.excludeType drops entries of that type from eligibility', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\ntags: [foo]\n---\nbody')
    seedXfTree(kb)
    const res = await retrieve(kb, 'foo', { excludeType: 'cross_functional', limit: 10 })
    expect(res.articles.every(a => a.type !== 'cross_functional')).toBe(true)
  })

  it('AC-WR-4: opts.includeUniversal alone (no keywords) returns ONLY universal articles', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      includeUniversal: true,
      limit: 10,
    })
    expect(res.articles.map(a => a.slug)).toEqual(['universal'])
  })

  it('AC-WR-5: with both query and keywords, token-bag filter runs first, then scoreEntry ranks survivors', async () => {
    seedXfTree(kb)
    // Search by query "overlap" (matches title "Overlap3" + "Overlap1") AND keywords excluding overlap-1
    const res = await retrieve(kb, 'overlap', {
      type: 'cross_functional',
      keywords: 'personal view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('overlap-3')
    expect(slugs).not.toContain('overlap-1')
  })

  it('AC-WR-5: matchedTerms includes overlap tokens when only keywords are set', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    const overlap3 = res.articles.find(a => a.slug === 'overlap-3')
    expect(overlap3).toBeDefined()
    expect(new Set(overlap3.matchedTerms)).toEqual(new Set(['personal', 'view']))
  })
})

describe('wikiRetrieval — empty reservoir determinism (AC-WR-7)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('returns articles: [] with no throw when no cross_functional dir exists', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\n---\n')
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'a b c',
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    expect(res.articles).toEqual([])
    expect(res.rejectedArticles).toEqual([])
    expect(typeof res.stale).toBe('boolean')
    // No throw, no LLM, no fallback ranking branch.
  })

  it('returns articles: [] when no token overlap reaches the floor and includeUniversal is false', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'no-such-keyword',
      minOverlap: 2,
      includeUniversal: false,
      limit: 10,
    })
    expect(res.articles).toEqual([])
  })
})

describe('wikiRetrieval — telemetry mode field (AC-WR-6)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('writes mode=keywords when only keywords are set', async () => {
    seedXfTree(kb)
    await retrieve(kb, '', { type: 'cross_functional', keywords: 'view', includeUniversal: true, limit: 5 })
    const logPath = join(kb, '_retrieval.log.jsonl')
    expect(existsSync(logPath)).toBe(true)
    const lines = readFileSync(logPath, 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('keywords')
  })

  it('writes mode=query when only query is set (backward-compat)', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\n---\n')
    await retrieve(kb, 'D', { limit: 5 })
    const lines = readFileSync(join(kb, '_retrieval.log.jsonl'), 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('query')
  })

  it('writes mode=query+keywords when both are set', async () => {
    seedXfTree(kb)
    await retrieve(kb, 'Overlap', { type: 'cross_functional', keywords: 'personal', minOverlap: 1, limit: 5 })
    const lines = readFileSync(join(kb, '_retrieval.log.jsonl'), 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('query+keywords')
  })
})
```

- [ ] **Step 2.1.4: Write `cmd-retrieve.test.mjs`** covering AC-CR-1..9 + AC-H-1 + AC-T-3.

```javascript
// skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-retrieve.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-'))
  mkdirSync(join(kb, 'cross_functional'), { recursive: true })
  writeFileSync(join(kb, 'cross_functional', 'universal.md'),
    '---\ntype: cross_functional\ntitle: Universal\nstatus: published\ntier: universal\napplies_to_keywords: []\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-3.md'),
    '---\ntype: cross_functional\ntitle: O3\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [personal, view, dark, mode]\n---\nbody')
  mkdirSync(join(kb, 'domain'), { recursive: true })
  writeFileSync(join(kb, 'domain', 'd.md'),
    '---\ntype: domain\ntitle: Login\nstatus: published\ntags: [login]\n---\nbody')
  return kb
}

describe('cmd-retrieve — backward compat (AC-CR-1, AC-CR-2)', () => {
  it('--query alone behaves byte-identically to today (legacy path)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'Login', '--json'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles.some(a => a.slug === 'd')).toBe(true)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-9: no --query, no --keywords, no flags exits 2 with the multi-input gate message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/at least one of --query or --keywords/i)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — enum validation (AC-CR-3, AC-CR-4)', () => {
  it('AC-CR-3: --type unknown exits 2 with "must be one of" message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--type', 'unknown'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--type must be one of domain, operational, cross_functional')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-4: --exclude-type unknown exits 2 with "must be one of" message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--exclude-type', 'unknown'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--exclude-type must be one of domain, operational, cross_functional')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-4: --type X --exclude-type X exits 2 with the cannot-both-be message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--query', 'x', '--type', 'domain', '--exclude-type', 'domain',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--type and --exclude-type cannot both be 'domain'/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — --min-overlap parsing (AC-CR-5)', () => {
  it('negative or non-numeric --min-overlap exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--query', 'x', '--min-overlap', '-1',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--min-overlap must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--min-overlap 0 is accepted (no overlap floor)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--keywords', 'personal', '--type', 'cross_functional', '--min-overlap', '0',
        '--include-universal', '--json',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — XF reservoir call (AC-CR-1, AC-CR-6, AC-CR-7, AC-CR-8)', () => {
  it('matches the source spec §6.2 example call shape and returns universal + overlap-3', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'Personal-View, dark_mode iOS!',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      const slugs = out.articles.map(a => a.slug).sort()
      expect(slugs).toEqual(['overlap-3', 'universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-8: --keywords tokenization is normalised — punctuation-equivalent forms match', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'personal view dark mode',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: 15000 })
      const slugs = JSON.parse(r.stdout).articles.map(a => a.slug).sort()
      expect(slugs).toEqual(['overlap-3', 'universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-CR-9: --type cross_functional --include-universal with no query/keywords returns only universal articles', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles.map(a => a.slug)).toEqual(['universal'])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve — empty-reservoir determinism (AC-WR-7 surface)', () => {
  it('returns empty articles deterministically on an empty knowledge tree (no error)', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-empty-'))
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--type', 'cross_functional',
        '--keywords', 'anything',
        '--min-overlap', '2',
        '--include-universal',
        '--json',
      ], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles).toEqual([])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})

describe('cmd-retrieve --help (AC-H-1)', () => {
  it('documents all five new flags and the multi-input rule', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    for (const flag of ['--type', '--exclude-type', '--keywords', '--min-overlap', '--include-universal']) {
      expect(r.stdout).toContain(flag)
    }
    expect(r.stdout).toMatch(/either --query or --keywords|--query or --keywords/i)
  })
})
```

- [ ] **Step 2.1.5: Run the suite to confirm the new tests fail (red phase)**

Run: `cd skills/strategy-knowledge && npm test`

Expected:
- `tokenBagOverlap.test.mjs` fails with `Cannot find module './tokenBagOverlap.mjs'` (or `ERR_MODULE_NOT_FOUND`) — file not yet created.
- `catalogBuilder.xfFields.test.mjs` fails on the XF-fields assertions — `buildCatalog` does not yet surface the new fields.
- `wikiRetrieval.xf.test.mjs` fails on every token-bag assertion — `retrieve` does not yet accept `keywords` / `excludeType` / `minOverlap` / `includeUniversal`.
- `cmd-retrieve.test.mjs` fails on every new flag — `cmd-retrieve.mjs` does not yet parse the flags or implement the multi-input gate.
- **Every other existing test file remains green.** If any pre-existing test goes red, STOP and report — that signals a defect in the new test fixtures, not in the impl.

- [ ] **Step 2.1.6: Commit the red phase**

```bash
git add skills/strategy-knowledge/scripts/test/tokenBagOverlap.test.mjs \
        skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs \
        skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs
git commit -m "test(strategy-knowledge): red-phase tests for token-bag retrieval, XF catalog fields, cmd-retrieve flags (item 002)"
```

---

### Step 2.2: Token-bag helper — pure module + green its tests

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` (≤ 50 lines; zero dependencies, no `node:` imports needed).

**Touches:** new file only. No existing file changes.

**Code intent:**
- Export two pure functions: `tokenize(input)` and `countOverlap(leftTokens, rightTokens)`.
- `tokenize(input)`:
  - Accepts `string`, `string[]`, `Set<string>`, `undefined`, `null`.
  - For `undefined` / `null` / empty input → returns a new empty `Set<string>`.
  - For `string[]` → joins on a single space (`' '`).
  - For `Set<string>` → converts to array via `Array.from(...)`, joins on a single space (per OQ-2: pass through the same pipeline so `Set(['Personal-View'])` round-trips to `Set(['personal','view'])`).
  - For `string` → uses directly.
  - Then: lowercase, split on `/[^a-z0-9]+/`, filter empty strings, build into a `Set<string>` (dedupes automatically).
  - Returns a new `Set<string>` — never mutates the input.
- `countOverlap(leftTokens, rightTokens)`:
  - Accepts two `Set<string>` operands (callers are responsible for tokenizing first — this is the cheap inner-loop primitive used per-entry in the retrieval filter).
  - If either is empty (or null/undefined) → returns `0`.
  - Otherwise: iterates the smaller set (cheap optimisation since `Set.has` is O(1)) and counts membership in the other; returns the integer cardinality of the intersection.
  - Does NOT mutate either operand.

```javascript
// skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs
// Pure module: deterministic token-bag tokenization + set-intersection cardinality.
// No imports — zero dependencies, importable in any environment.
// Contract: per ADR-0002, retrieval uses lowercased, alphanumeric-split, distinct-set
// overlap. The two functions here are the single source of truth.

/**
 * Tokenize an input into a Set<string> of lowercased, alphanumeric-only tokens.
 *
 * Accepts string, string[], Set<string>, undefined, null.
 *  - Arrays join on ' ' before splitting.
 *  - Sets are converted via Array.from then join on ' '.
 *  - undefined / null / empty input → empty Set (no throw).
 *
 * The split regex /[^a-z0-9]+/ is ASCII-only by design — multi-byte characters
 * round-trip to empty tokens and are filtered out.
 *
 * Pure: never mutates the input.
 *
 * @param {string | string[] | Set<string> | null | undefined} input
 * @returns {Set<string>}
 */
export function tokenize(input) {
  if (input == null) return new Set()
  let text
  if (typeof input === 'string') {
    text = input
  } else if (Array.isArray(input)) {
    text = input.join(' ')
  } else if (input instanceof Set) {
    text = Array.from(input).join(' ')
  } else {
    return new Set()
  }
  const out = new Set()
  for (const tok of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (tok) out.add(tok)
  }
  return out
}

/**
 * Count distinct shared tokens between two Set<string> operands (set-intersection
 * cardinality, NOT multiset).
 *
 * Commutative; returns 0 for empty / nullish input on either side. Pure: never
 * mutates either input.
 *
 * @param {Set<string> | null | undefined} leftTokens
 * @param {Set<string> | null | undefined} rightTokens
 * @returns {number}
 */
export function countOverlap(leftTokens, rightTokens) {
  if (!leftTokens || !rightTokens) return 0
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0
  const [smaller, larger] = leftTokens.size <= rightTokens.size
    ? [leftTokens, rightTokens]
    : [rightTokens, leftTokens]
  let n = 0
  for (const tok of smaller) {
    if (larger.has(tok)) n++
  }
  return n
}
```

**Tests:** AC-TB-1..6 (all in `tokenBagOverlap.test.mjs`).

**Verification:**

- [ ] **Step 2.2.1: Apply the edit, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/tokenBagOverlap.test.mjs`

Expected: every assertion in `tokenBagOverlap.test.mjs` PASSES.

- [ ] **Step 2.2.2: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs
git commit -m "feat(strategy-knowledge): add tokenBagOverlap.mjs — pure tokenize + countOverlap (item 002 AC-TB-1..6)"
```

---

### Step 2.3: Catalog entry shape extension — additive XF fields with preserved invariant

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`.

**Touches:**
- Lines 71-82 (the `entries.push({...})` block): keep the existing 10 fields in their established order (`slug`, `title`, `type`, `tags`, `status`, `search_text`, `body_path`, `created_at`, `updated_at`, `source`). Build the entry object as `const entry = { slug, title, ... source: ... }` UNCHANGED, then conditionally assign the three new fields after construction — only when each is well-formed in the source frontmatter. This pattern preserves byte-stable JSON for two-type trees (the new fields never appear when their source is absent) per AC-CB-2 (002).
- After the `entries.push(entry)` line (currently line 82): NO change. The append happens at the same site; the new fields ride through the existing JSON-stringify path.
- Coerce `minimum_keyword_overlap` via `Number(...)` (the parser returns strings for bare scalars). Validate it as a finite positive integer; otherwise push a warning and OMIT.

Replace lines 71-82 with this expanded block:

```javascript
const entry = {
  slug,
  title: frontmatter.title || slug,
  type: isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type,
  tags,
  status: String(frontmatter.status || 'draft'),
  search_text: searchText,
  body_path: bodyPath,
  created_at: frontmatter.created_at || null,
  updated_at: frontmatter.updated_at || null,
  source: frontmatter.source || null,
}

// AC-CB-1 (002), AC-CB-2 (002), AC-CB-3 (002): append XF fields only when present
// and well-formed. Field-order matters because JSON.stringify(entries) drives content_hash.
if (Array.isArray(frontmatter.applies_to_keywords)) {
  entry.applies_to_keywords = frontmatter.applies_to_keywords.map(String)
}
if (typeof frontmatter.tier === 'string' && frontmatter.tier !== '') {
  entry.tier = frontmatter.tier
}
if ('minimum_keyword_overlap' in frontmatter) {
  const n = Number(frontmatter.minimum_keyword_overlap)
  if (Number.isFinite(n) && Number.isInteger(n) && n > 0) {
    entry.minimum_keyword_overlap = n
  } else {
    warnings.push(`${bodyPath}: minimum_keyword_overlap is not a positive integer — falling back to per-call --min-overlap`)
  }
}

entries.push(entry)
```

**Code intent recap (per AC):**
- AC-CB-1 (002): handled by the three conditional `entry.X = ...` assignments.
- AC-CB-2 (002): handled by the existence guards (`Array.isArray`, `typeof === 'string'`, `'minimum_keyword_overlap' in frontmatter`). When source frontmatter lacks any of the three keys, the corresponding `entry.X` assignment never runs, so the property does not appear on the entry — the JSON-stringified shape is byte-identical to the post-001 baseline.
- AC-CB-3 (002): handled by ordering — the construction of the base entry happens first (10 keys in established order), then the three optional assignments append in the canonical order `applies_to_keywords` → `tier` → `minimum_keyword_overlap`. `Object.keys(entry)` preserves insertion order in V8, so `JSON.stringify(entry)` is deterministic.

**Tests:** AC-CB-1 (002), AC-CB-2 (002), AC-CB-3 (002), AC-T-4 (all in `catalogBuilder.xfFields.test.mjs`).

**Verification:**

- [ ] **Step 2.3.1: Apply the edit, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/catalogBuilder.xfFields.test.mjs`

Expected: every assertion in `catalogBuilder.xfFields.test.mjs` PASSES, including the `'applies_to_keywords' in e` falsy checks for the no-XF-fields case.

- [ ] **Step 2.3.2: Re-run the entire item-001 `catalogBuilder.test.mjs` to verify AC-CB-4 invariant holds.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/catalogBuilder.test.mjs`

Expected: every assertion still passes — particularly the AC-CB-4 test "produces identical entries + content_hash for a domain+operational-only tree" which IS the synthetic two-type tree the spec calls out. If that test goes red, the additive extension violated AC-CB-2 (002) — STOP and report.

- [ ] **Step 2.3.3: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs
git commit -m "feat(strategy-knowledge): surface applies_to_keywords/tier/minimum_keyword_overlap on XF catalog entries (item 002 AC-CB-1..3 (002))"
```

---

### Step 2.4: `xfReservoirFilter.mjs` + `wikiRetrieval.mjs` engine additions

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs` (~60 lines; pure helper module, imports only `tokenBagOverlap`).
- Modify: `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` (add ~40 lines; the new branch is small because the bulk of the filter logic lives in the extracted helper).

**Touches in `xfReservoirFilter.mjs`** (new file):

```javascript
// skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs
// Pure helper: applies the deterministic token-bag filter to a list of catalog entries.
// Extracted from wikiRetrieval.mjs to keep that file under the 200-line soft target
// (per AC-X-3 of item 002 spec).
//
// Inputs:
//   entries — array of catalog entries (already filtered by status + type + excludeType)
//   opts.keywords — Set<string>; may be empty (degenerate case)
//   opts.minOverlap — non-negative integer; the per-call floor
//   opts.includeUniversal — boolean; whether to bypass the floor for tier=universal entries
//
// Outputs:
//   { retained: Array<{ entry, overlapTokens: string[] }>, mode: 'keywords' | 'query+keywords' }
//   where `overlapTokens` is the sorted list of tokens that contributed to the match (used
//   to populate matchedTerms in wikiRetrieval).
//
// No side effects, no I/O, no LLM. Per ADR-0002.

import { tokenize, countOverlap } from './tokenBagOverlap.mjs'

/**
 * @param {Array<object>} eligibleEntries
 * @param {{ keywords: Set<string>, minOverlap: number, includeUniversal: boolean }} opts
 * @returns {Array<{ entry: object, overlapTokens: string[] }>}
 */
export function filterByTokenBag(eligibleEntries, opts) {
  const { keywords, minOverlap, includeUniversal } = opts
  const survivors = []

  for (const entry of eligibleEntries) {
    const rawKw = entry.applies_to_keywords
    const isUniversal = Array.isArray(rawKw) && rawKw.length === 0
    const hasKwField = Array.isArray(rawKw)

    // Universal-tier bypass: applies_to_keywords: [] AND includeUniversal flag set.
    if (isUniversal) {
      if (includeUniversal) {
        survivors.push({ entry, overlapTokens: [] })
      }
      continue
    }

    // Entry has no applies_to_keywords field at all (e.g., a domain/operational article).
    // Without keywords to overlap against, it cannot match the token-bag filter — drop it.
    if (!hasKwField) continue

    // Degenerate case: keywords Set is empty (caller passed --include-universal alone).
    // No domain-tagged article can match — drop.
    if (keywords.size === 0) continue

    // Standard domain-tagged path.
    const entryTokens = tokenize(rawKw)
    const overlap = countOverlap(keywords, entryTokens)

    // Per-article floor takes precedence when stricter (AC-WR-3 Math.max).
    const perArticleFloor = Number(entry.minimum_keyword_overlap) || 0
    const threshold = Math.max(minOverlap, perArticleFloor)

    if (overlap >= threshold) {
      // Compute the actual overlapping tokens so matchedTerms can show *why* the article matched.
      const overlapTokens = []
      for (const tok of keywords) {
        if (entryTokens.has(tok)) overlapTokens.push(tok)
      }
      overlapTokens.sort()
      survivors.push({ entry, overlapTokens })
    }
  }

  return survivors
}
```

**Touches in `wikiRetrieval.mjs`:**

- Line 20 (imports): add `import { tokenize } from './tokenBagOverlap.mjs'` and `import { filterByTokenBag } from './xfReservoirFilter.mjs'`.
- Line 44 (destructure): extend to `const { limit = 5, type, excludeType, includeDeprecated = false, includeUniversal = false } = opts`. Also pull `keywords` and `minOverlap` (handled below).
- AFTER the destructure block (right after line 44), normalize `keywords` and `minOverlap`:

```javascript
// AC-WR-1: opts.keywords may be string | string[] | Set<string>; coerce via tokenize().
const keywordTokens = opts.keywords != null ? tokenize(opts.keywords) : new Set()
const minOverlap = (typeof opts.minOverlap === 'number' && opts.minOverlap >= 0)
  ? Math.floor(opts.minOverlap)
  : 0
```

- Lines 102-106 (eligibility filter): extend with `excludeType`:

```javascript
const eligible = allEntries.filter(e => {
  if (!includeDeprecated && e.status === 'deprecated') return false
  if (type && e.type !== type) return false
  if (excludeType && e.type === excludeType) return false
  return true
})
```

- AFTER the eligibility filter (between lines 106 and 108), insert the token-bag branch. The branch is ACTIVE iff `keywordTokens.size > 0` OR `includeUniversal === true` (i.e., the caller opted into the XF pipeline somehow). Otherwise the legacy path runs unchanged.

```javascript
// AC-WR-3, AC-WR-4: token-bag filter branch. Active when keywords were provided
// OR includeUniversal was set (universal-only mode per AC-CR-9).
const useTokenBag = keywordTokens.size > 0 || includeUniversal
let tokenBagSurvivors = null
if (useTokenBag) {
  tokenBagSurvivors = filterByTokenBag(eligible, {
    keywords: keywordTokens,
    minOverlap,
    includeUniversal,
  })
}
```

- Lines 117-123 (`scored` construction): replace with a branched form that handles three modes:

```javascript
// Score entries:
//  - mode=query (legacy):              entries → scoreEntry against queryTerms
//  - mode=keywords (token-bag only):   tokenBagSurvivors each score 1, matchedTerms = overlapTokens
//  - mode=query+keywords:              tokenBagSurvivors → scoreEntry; matchedTerms unions overlap + query
const queryTerms = String(query || '')
  .toLowerCase()
  .split(/\s+/)
  .filter(Boolean)
const hasQuery = queryTerms.length > 0
const minScore = !hasQuery ? 0 : (typeof opts.minScore === 'number' ? opts.minScore : 0)

let scored
let mode
if (useTokenBag && hasQuery) {
  mode = 'query+keywords'
  scored = tokenBagSurvivors.map(({ entry, overlapTokens }) => {
    const { score, matchedTerms } = scoreEntry(entry, queryTerms)
    const merged = new Set([...overlapTokens, ...matchedTerms])
    return { entry, score: score > 0 ? score : 1, matchedTerms: [...merged] }
  }).filter(({ score }) => score > 0)
} else if (useTokenBag) {
  mode = 'keywords'
  // AC-WR-5: surviving entries score 1 each (same convention as legacy empty-query branch)
  scored = tokenBagSurvivors.map(({ entry, overlapTokens }) => ({
    entry, score: 1, matchedTerms: overlapTokens,
  }))
} else {
  mode = 'query'
  scored = eligible.map(entry => {
    if (!hasQuery) {
      return { entry, score: 1, matchedTerms: [] }
    }
    const { score, matchedTerms } = scoreEntry(entry, queryTerms)
    return { entry, score, matchedTerms }
  }).filter(({ score }) => score > 0)
}
```

- Line 125 (sort) — unchanged.
- Line 160 (telemetry call): pass `mode` through:

```javascript
writeTelemetry(knowledgeDir, query, articles.length, type, mode)
```

- Lines 219-231 (`writeTelemetry` signature + body): extend to accept and record `mode`:

```javascript
function writeTelemetry(knowledgeDir, query, resultCount, type, mode) {
  try {
    const entry = JSON.stringify({
      query,
      result_count: resultCount,
      timestamp: new Date().toISOString(),
      type: type || null,
      mode: mode || 'query',
    })
    appendFileSync(join(knowledgeDir, '_retrieval.log.jsonl'), entry + '\n')
  } catch {
    // Silently ignore telemetry failures
  }
}
```

- Update the JSDoc for `retrieve(...)` at lines 25-42 to document the new `opts` fields: `keywords`, `excludeType`, `minOverlap`, `includeUniversal`. Add a one-line note: "When opts.keywords is provided, retrieval uses the deterministic token-bag pipeline (see ADR-0002)."

**Code intent recap (per AC):**
- AC-WR-1: handled by the `tokenize(opts.keywords)` coercion that accepts `string`, `string[]`, `Set<string>` (from step 2.2's helper).
- AC-WR-2: handled by the `excludeType` filter line in the eligibility block.
- AC-WR-3: handled by `filterByTokenBag()` in `xfReservoirFilter.mjs` — the per-article `Math.max(minOverlap, perArticleFloor)` rule.
- AC-WR-4: handled by `filterByTokenBag()`'s universal-tier branch.
- AC-WR-5: handled by the three-mode `scored` construction; `matchedTerms` is the union of `overlapTokens` and `scoreEntry` terms in `query+keywords` mode.
- AC-WR-6: handled by the new `mode` field plumbed through to `writeTelemetry`.
- AC-WR-7: handled implicitly — when `tokenBagSurvivors` is empty (no universal entries, no overlap-clearing entries), `scored` is `[]`, `topEntries` is `[]`, `articles` is `[]`. No throw. No fallback to ranked match.

**Tests:** AC-WR-1..7 (all in `wikiRetrieval.xf.test.mjs`).

**Verification:**

- [ ] **Step 2.4.1: Apply the edits to both files, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/wikiRetrieval.xf.test.mjs`

Expected: every assertion in `wikiRetrieval.xf.test.mjs` PASSES.

- [ ] **Step 2.4.2: Re-run the full strategy-knowledge suite to confirm no regression.**

Run: `cd skills/strategy-knowledge && npm test`

Expected: every test in `wikiRetrieval.minScore.test.mjs` (the pre-existing test) still passes — AC-T-5 mandates no edits to existing tests, so the legacy path must continue to behave identically. If `wikiRetrieval.minScore.test.mjs` goes red, the engine's legacy branch was modified inadvertently — STOP and report.

- [ ] **Step 2.4.3: Confirm `wikiRetrieval.mjs` stayed under 200 lines (AC-X-3).**

Run: `wc -l skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs`

Expected: `wikiRetrieval.mjs` < 200; `xfReservoirFilter.mjs` ≤ 80. If `wikiRetrieval.mjs` crossed 200, move more logic (e.g., the three-mode scoring branch) into `xfReservoirFilter.mjs` and re-run.

- [ ] **Step 2.4.4: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs \
        skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs
git commit -m "feat(strategy-knowledge): add token-bag filter branch + excludeType + mode telemetry to retrieve() (item 002 AC-WR-1..7, AC-X-3)"
```

---

### Step 2.5: `cmd-retrieve.mjs` flag surface

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs`.

**Touches:**
- Line 5 (imports): add `import { ARTICLE_TYPES, isValidArticleType } from './articleFrontmatter.mjs'`.
- Lines 7-19 (`usage()`): rewrite to document all five new flags, the multi-input gate, and the `--min-overlap` default rule.
- Lines 28-39 (arg-parse loop + state declarations): extend.
- Lines 41-46 (the `if (!query)` early-exit): replace with the new multi-input gate per AC-CR-9.
- Line 48 (the `retrieve(...)` call): pass through the new `opts`.

Rewrite `usage()`:

```javascript
function usage() {
  console.log('Usage: cmd-retrieve.mjs <knowledge-dir> [--query <text>] [--keywords <bag>] [options]')
  console.log('')
  console.log('Inputs (at least one required):')
  console.log('  --query <text>            Search text (legacy mode — keyword ranking over title/tags/body)')
  console.log('  --keywords "<bag>"        Token-bag mode — match against frontmatter applies_to_keywords (ADR-0002)')
  console.log('')
  console.log('Options:')
  console.log('  --limit <n>               Max results (default: 5)')
  console.log('  --type <type>             Filter by article type: domain | operational | cross_functional')
  console.log('  --exclude-type <type>     Exclude a type (e.g., to drop cross_functional from Phase 0)')
  console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
  console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
  console.log('  --include-universal       Include universal-tier articles (applies_to_keywords: []).')
  console.log('                            Meaningful only with --type cross_functional; no-op otherwise.')
  console.log('  --json                    Output as JSON instead of table')
  console.log('')
  console.log('Examples:')
  console.log('  run.sh retrieve --query "prompt import"')
  console.log('  run.sh retrieve --query "session timeout" --type operational --json')
  console.log('  run.sh retrieve --type cross_functional --keywords "personal-view dark-mode" --min-overlap 2 --include-universal --json')
}
```

Rewrite the arg-parse + state block (replacing lines 28-46):

```javascript
const args = process.argv.slice(3)
let query = null
let limit = 5
let type = undefined
let excludeType = undefined
let keywords = null
let minOverlapRaw = null
let includeUniversal = false
let jsonOutput = false

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--query' && args[i + 1]) { query = args[++i] }
  else if (args[i] === '--limit' && args[i + 1]) { limit = parseInt(args[++i], 10) || 5 }
  else if (args[i] === '--type' && args[i + 1]) { type = args[++i] }
  else if (args[i] === '--exclude-type' && args[i + 1]) { excludeType = args[++i] }
  else if (args[i] === '--keywords' && args[i + 1]) { keywords = args[++i] }
  else if (args[i] === '--min-overlap' && args[i + 1]) { minOverlapRaw = args[++i] }
  else if (args[i] === '--include-universal') { includeUniversal = true }
  else if (args[i] === '--json') { jsonOutput = true }
}

// AC-CR-3: --type enum validation
if (type !== undefined && !isValidArticleType(type)) {
  console.error(`Error: --type must be one of ${ARTICLE_TYPES.join(', ')}`)
  process.exit(2)
}

// AC-CR-4: --exclude-type enum validation + collision check
if (excludeType !== undefined && !isValidArticleType(excludeType)) {
  console.error(`Error: --exclude-type must be one of ${ARTICLE_TYPES.join(', ')}`)
  process.exit(2)
}
if (type !== undefined && excludeType !== undefined && type === excludeType) {
  console.error(`Error: --type and --exclude-type cannot both be '${type}'`)
  process.exit(2)
}

// AC-CR-5: --min-overlap parsing — non-negative integer
let minOverlap
if (minOverlapRaw !== null) {
  const n = parseInt(minOverlapRaw, 10)
  if (!Number.isFinite(n) || n < 0 || String(n) !== String(minOverlapRaw).trim()) {
    console.error('Error: --min-overlap must be a non-negative integer')
    process.exit(2)
  }
  minOverlap = n
} else {
  // AC-CR-6 (per OQ-1 decision in §0): always default to 1. Callers (QPO item 004) pass
  // --min-overlap 2 explicitly for the XF reservoir case per source spec §6.2.
  minOverlap = 1
}

// AC-CR-9: multi-input gate. At least one of --query, --keywords, or (--type cross_functional + --include-universal) is required.
const hasUniversalOnlyMode = includeUniversal && type === 'cross_functional'
if (query === null && keywords === null && !hasUniversalOnlyMode) {
  console.error('Error: at least one of --query or --keywords (or --include-universal with --type cross_functional) is required')
  console.error('')
  usage()
  process.exit(2)
}

const result = await retrieve(knowledgeDir, query || '', {
  limit,
  type,
  excludeType,
  keywords,
  minOverlap,
  includeUniversal,
})
```

**Code intent recap (per AC):**
- AC-CR-1: handled by the five new arg-parse branches.
- AC-CR-2: handled by replacing the `if (!query)` exit with the multi-input gate; `--query` is no longer mandatory.
- AC-CR-3: handled by the `isValidArticleType(type)` check.
- AC-CR-4: handled by the `isValidArticleType(excludeType)` check + the `type === excludeType` collision branch.
- AC-CR-5: handled by `parseInt` + `Number.isFinite` + `n < 0` + the round-trip check (`String(n) !== String(minOverlapRaw).trim()` rejects e.g. `"1.5"` and `"not_a_number"` — `parseInt("1.5")` returns 1, but the round-trip check catches the truncation).
- AC-CR-6: handled by the `minOverlap = (type === 'cross_functional' && keywords !== null) ? 2 : 1` default rule.
- AC-CR-7: handled implicitly — `includeUniversal` is passed through to the engine; when `type !== 'cross_functional'`, the engine's `filterByTokenBag` only retains entries whose eligibility passed (so non-XF entries that lack `applies_to_keywords` are dropped — see step 2.4's filter), making the flag a silent no-op for non-XF types.
- AC-CR-8: handled implicitly — `keywords` is forwarded verbatim to the engine, which calls `tokenize(opts.keywords)` (the same helper applied to `applies_to_keywords`), guaranteeing identical normalization.
- AC-CR-9: handled by the multi-input gate.
- AC-SH-1: no edits to `run.sh` — verified by `git diff --stat` showing zero changes to that file.
- AC-H-1: handled by the rewritten `usage()`.

**Tests:** AC-CR-1..9, AC-H-1, AC-T-3 (all in `cmd-retrieve.test.mjs`).

**Verification:**

- [ ] **Step 2.5.1: Apply the edits, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-retrieve.test.mjs`

Expected: every assertion in `cmd-retrieve.test.mjs` PASSES.

- [ ] **Step 2.5.2: Re-run the full strategy-knowledge suite.**

Run: `cd skills/strategy-knowledge && npm test`

Expected: the entire suite is green. Particularly `wikiRetrieval.minScore.test.mjs` and `wikiRetrieval.lazyRebuild.test.mjs` must remain green — the legacy retrieve path is unchanged when only `--query` is passed.

- [ ] **Step 2.5.3: Confirm `cmd-retrieve.mjs` stayed under 200 lines (AC-X-3).**

Run: `wc -l skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs`

Expected: `cmd-retrieve.mjs` < 200. If it crossed, extract the validation chunk into a helper module (`cmdRetrieveArgs.mjs`) — but the budgeted change is ~70 lines added to a 71-line file, putting the total near 145, comfortably under.

- [ ] **Step 2.5.4: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs
git commit -m "feat(strategy-knowledge): add --type/--exclude-type/--keywords/--min-overlap/--include-universal flags + multi-input gate (item 002 AC-CR-1..9, AC-H-1)"
```

---

### Step 2.6: Green-phase verification + invariant proofs

- [ ] **Step 2.6.1: Run the full strategy-knowledge vitest suite.**

Run: `cd skills/strategy-knowledge && npm test`

Expected: all tests green, including the four new test files. No skipped tests.

- [ ] **Step 2.6.2: Prove AC-T-5 invariant — no existing test file was edited.**

Run: `git diff --stat skills/strategy-knowledge/scripts/test/`

Expected: only ADDITIONS for the four new files (`tokenBagOverlap.test.mjs`, `catalogBuilder.xfFields.test.mjs`, `wikiRetrieval.xf.test.mjs`, `cmd-retrieve.test.mjs`). Zero lines deleted or modified in any other test file. If any existing test file shows a `-N` modification count, STOP and report — the spec forbids edits to existing tests in this item.

- [ ] **Step 2.6.3: Prove AC-X-3 file-size soft target.**

Run: `wc -l skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`

Expected:
- `tokenBagOverlap.mjs` ≤ 60
- `xfReservoirFilter.mjs` ≤ 80
- `cmd-retrieve.mjs` < 200
- `wikiRetrieval.mjs` < 200
- `catalogBuilder.mjs` < 160

If any file crosses the 200-line soft target, the impl agent extracts another helper. The `cmd-retrieve.mjs` budget is the tightest — if it crosses, extract the arg-validation block into `cmdRetrieveArgs.mjs`.

- [ ] **Step 2.6.4: Prove AC-X-1 + AC-X-2 — no new top-level npm dependency.**

Run: `git diff -- skills/strategy-knowledge/package.json package.json`

Expected: no output (zero changes to either `package.json`).

- [ ] **Step 2.6.5: Prove AC-X-2 — no LLM dispatch on the retrieval path.**

Run:
```bash
grep -rE "(SPAWN_BRIDGE|runSubagent|spawn_manifest)" \
  skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
  skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs \
  skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs \
  skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs
```

Expected: no output (no matches). If any of those tokens appears, the deterministic-only contract was violated — STOP and report.

- [ ] **Step 2.6.6: Prove AC-SH-1 — no change to `run.sh`.**

Run: `git diff -- skills/strategy-knowledge/scripts/run.sh`

Expected: no output.

- [ ] **Step 2.6.7: No additional commit needed here.** This step is purely verification. If any check fails, fix and re-commit; only proceed when all green.

---

## 3. Verification commands (run-all)

The impl agent runs this ordered list at the end as a single-pass sanity check before reporting the item complete. Every command's expected output is stated; deviations are blockers.

```bash
# 3.1 Full suite, must be green.
cd skills/strategy-knowledge && npm test
# Expected: all suites pass, including the four new files.

# 3.2 CLI smoke: §6.2 example call shape on an empty knowledge tree returns empty deterministically.
EMPTY_KB="$(mktemp -d)"
node skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs "$EMPTY_KB" \
  --type cross_functional --keywords "personal-view dark-mode" --min-overlap 2 --include-universal --json
echo "exit=$?"
rm -rf "$EMPTY_KB"
# Expected: exit=0; stdout is JSON with articles: [] (deterministic, no error).

# 3.3 Programmatic content_hash invariant — re-run item 001's AC-CB-4 logic on current code.
node -e '
import("./skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs").then(async m => {
  const fs = await import("node:fs"); const path = await import("node:path"); const os = await import("node:os");
  const kb = fs.mkdtempSync(path.join(os.tmpdir(), "hash-invariant-"));
  fs.mkdirSync(path.join(kb, "domain"), { recursive: true });
  fs.mkdirSync(path.join(kb, "operational"), { recursive: true });
  fs.writeFileSync(path.join(kb, "domain", "d.md"),
    "---\ntype: domain\ntitle: D\ntags: [t]\n---\nbody d");
  fs.writeFileSync(path.join(kb, "operational", "o.md"),
    "---\ntype: operational\ntitle: O\ntags: [t]\n---\nbody o");
  const { catalog } = await m.buildCatalog(kb);
  // The expected hash is whatever the item 001 QA pass recorded; the test is that the
  // entries[] JSON contains NO XF fields when source frontmatter lacks them.
  const json = JSON.stringify(catalog.entries);
  console.log("hash=" + catalog.content_hash);
  console.log("has_applies_to_keywords=" + json.includes("applies_to_keywords"));
  console.log("has_tier=" + json.includes("\"tier\""));
  console.log("has_min_kw_overlap=" + json.includes("minimum_keyword_overlap"));
  fs.rmSync(kb, { recursive: true, force: true });
});'
# Expected: hash=<32-char hex>; has_applies_to_keywords=false; has_tier=false; has_min_kw_overlap=false.
# The hash must equal the value recorded during item 001 QA on the same fixture
# (operator pulls that from output/qa-plan-orchestrator/<item-001 QA artifacts> or
# from 001-qa.md if it captured the hash). If the hash differs, AC-CB-2 (002) was violated.

# 3.4 Subprocess smoke of cmd-retrieve --type unknown (exit 2 with enum message).
node skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs /tmp/no-such-kb --query x --type unknown
echo "exit=$?"
# Expected: stderr contains "--type must be one of domain, operational, cross_functional"; exit=2.

# 3.5 Subprocess smoke of cmd-retrieve --exclude-type unknown (exit 2 with enum message).
node skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs /tmp/no-such-kb --query x --exclude-type unknown
echo "exit=$?"
# Expected: stderr contains "--exclude-type must be one of domain, operational, cross_functional"; exit=2.

# 3.6 Helper behavior assertion via node -e.
node -e '
import("./skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs").then(m => {
  const t = m.tokenize("Dossier-Shortcut, Convert");
  const o = m.countOverlap(new Set(["dossier", "shortcut"]), new Set(["dossier", "render"]));
  console.log("tokens=" + JSON.stringify(Array.from(t).sort()));
  console.log("overlap=" + o);
});'
# Expected: tokens=["convert","dossier","shortcut"]; overlap=1.

# 3.7 No new package.json dependency.
git diff -- skills/strategy-knowledge/package.json package.json
# Expected: empty diff.

# 3.8 No existing tests were modified.
git diff --stat skills/strategy-knowledge/scripts/test/ | grep -vE 'tokenBagOverlap|catalogBuilder\.xfFields|wikiRetrieval\.xf|cmd-retrieve\.test' || true
# Expected: no output (or only lines for the four new files).

# 3.9 No LLM dispatch on the retrieval path.
grep -rE "(SPAWN_BRIDGE|runSubagent|spawn_manifest)" \
  skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
  skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs \
  skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs \
  skills/strategy-knowledge/scripts/lib/xfReservoirFilter.mjs
# Expected: no output.

# 3.10 --help documents all five new flags + the multi-input rule.
node skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs --help
# Expected: stdout includes a line for each of --type, --exclude-type, --keywords,
# --min-overlap, --include-universal; mentions "--query or --keywords".

# 3.11 No change to run.sh (AC-SH-1).
git diff -- skills/strategy-knowledge/scripts/run.sh
# Expected: empty diff.
```

If ALL eleven commands produce the expected output, item 002 is shipped.

---

## 4. Acceptance-criteria coverage matrix

Every AC ID from `002-spec.md` appears exactly once on the left. The "Step" column points at the §2 step that satisfies it; the "Test" column points at the assertion(s) that prove it.

| AC ID            | Step       | Test (file → assertion)                                                                              |
|------------------|------------|------------------------------------------------------------------------------------------------------|
| AC-TB-1          | 2.2        | `tokenBagOverlap.test.mjs` → describe block "tokenize" + "countOverlap" (module export shape)        |
| AC-TB-2          | 2.2        | `tokenBagOverlap.test.mjs` → "lowercases, splits on non-alphanumeric ASCII" + "accepts an array"      |
| AC-TB-3          | 2.2        | `tokenBagOverlap.test.mjs` → "returns an empty Set for undefined, null, empty string, and empty array" |
| AC-TB-4          | 2.2        | `tokenBagOverlap.test.mjs` → "returns the cardinality of the set-intersection (not multiset)"        |
| AC-TB-5          | 2.2        | `tokenBagOverlap.test.mjs` → "is commutative" + "returns 0 for empty input on either side" + "does not mutate" |
| AC-TB-6          | 2.2        | `tokenBagOverlap.test.mjs` → "produces byte-identical output across repeated calls" (both helpers)   |
| AC-CB-1 (002)    | 2.3        | `catalogBuilder.xfFields.test.mjs` → "surfaces applies_to_keywords, tier, minimum_keyword_overlap"   |
| AC-CB-2 (002)    | 2.3        | `catalogBuilder.xfFields.test.mjs` → "produces byte-identical entries[] for a domain+operational-only tree" + "omits the three new fields entirely when the source frontmatter lacks them" |
| AC-CB-3 (002)    | 2.3        | `catalogBuilder.xfFields.test.mjs` → "appends XF fields after existing fields in the order ..."      |
| AC-CR-1          | 2.5        | `cmd-retrieve.test.mjs` → "matches the source spec §6.2 example call shape" (all five flags exercised) |
| AC-CR-2          | 2.5        | `cmd-retrieve.test.mjs` → "--query alone behaves byte-identically" + multi-input gate test           |
| AC-CR-3          | 2.5        | `cmd-retrieve.test.mjs` → "--type unknown exits 2 with 'must be one of' message"                     |
| AC-CR-4          | 2.5        | `cmd-retrieve.test.mjs` → "--exclude-type unknown exits 2" + "--type X --exclude-type X exits 2"     |
| AC-CR-5          | 2.5        | `cmd-retrieve.test.mjs` → "negative or non-numeric --min-overlap exits 2" + "--min-overlap 0 accepted" |
| AC-CR-6          | 2.5        | `cmd-retrieve.test.mjs` → "matches the source spec §6.2 example call shape" implicitly relies on default rule |
| AC-CR-7          | 2.5, 2.4   | `wikiRetrieval.xf.test.mjs` → "opts.includeUniversal alone (no keywords) returns ONLY universal articles" |
| AC-CR-8          | 2.5        | `cmd-retrieve.test.mjs` → "--keywords tokenization is normalised — punctuation-equivalent forms match" |
| AC-CR-9          | 2.5        | `cmd-retrieve.test.mjs` → "no --query, no --keywords, no flags exits 2" + "--type cross_functional --include-universal with no query/keywords returns only universal" |
| AC-WR-1          | 2.4        | `wikiRetrieval.xf.test.mjs` → "accepts opts.keywords as a string" + "accepts opts.keywords as a Set<string>" |
| AC-WR-2          | 2.4        | `wikiRetrieval.xf.test.mjs` → "opts.excludeType drops entries of that type from eligibility"         |
| AC-WR-3          | 2.4        | `wikiRetrieval.xf.test.mjs` → "drops the overlap-1 article below the min-overlap floor" + "honors per-article minimum_keyword_overlap as a stricter floor" |
| AC-WR-4          | 2.4        | `wikiRetrieval.xf.test.mjs` → "opts.includeUniversal alone (no keywords) returns ONLY universal articles" |
| AC-WR-5          | 2.4        | `wikiRetrieval.xf.test.mjs` → "with both query and keywords, token-bag filter runs first, then scoreEntry ranks survivors" + "matchedTerms includes overlap tokens when only keywords are set" |
| AC-WR-6          | 2.4        | `wikiRetrieval.xf.test.mjs` → telemetry mode field describe block (three tests: keywords, query, query+keywords) |
| AC-WR-7          | 2.4        | `wikiRetrieval.xf.test.mjs` → "returns articles: [] with no throw when no cross_functional dir exists" + "returns articles: [] when no token overlap reaches the floor" + `cmd-retrieve.test.mjs` "returns empty articles deterministically on an empty knowledge tree" |
| AC-SH-1          | 2.6.6      | Verification: `git diff -- skills/strategy-knowledge/scripts/run.sh` empty                            |
| AC-H-1           | 2.5        | `cmd-retrieve.test.mjs` → "documents all five new flags and the multi-input rule"                    |
| AC-T-1           | 2.1.1, 2.2 | `tokenBagOverlap.test.mjs` is pure-input (no fs, no spawn) — verified by file content review         |
| AC-T-2           | 2.1.3, 2.4 | `wikiRetrieval.xf.test.mjs` uses `mkdtempSync` real temp dirs throughout                             |
| AC-T-3           | 2.1.4, 2.5 | `cmd-retrieve.test.mjs` uses `spawnSync(process.execPath, [CMD, ...])` throughout                    |
| AC-T-4           | 2.1.2, 2.3 | `catalogBuilder.xfFields.test.mjs` exists as a new file (route accepted by spec — not extension of existing catalogBuilder.test.mjs) |
| AC-T-5           | 2.6.2      | `git diff --stat skills/strategy-knowledge/scripts/test/` shows only ADDITIONS                       |
| AC-X-1           | 2.6.4      | `git diff -- skills/strategy-knowledge/package.json package.json` empty                              |
| AC-X-2           | 2.6.5      | `grep -rE "SPAWN_BRIDGE\|runSubagent\|spawn_manifest" ...` returns no matches on the retrieval path  |
| AC-X-3           | 2.6.3      | `wc -l` on the four scoped files; all under 200 after extracting `xfReservoirFilter.mjs`             |
| AC-X-4           | n/a        | No feature-name strings introduced — verified by file content review (no `personal view`, `dossier`, `shortcut`, etc. tokens in source — those appear only in `wikiRetrieval.xf.test.mjs` fixtures, which is acceptable because the AC-X-4 guard applies to `scripts/lib/` not to test fixtures) |

All 36 AC IDs from spec §2 covered exactly once.

---

## 5. What's intentionally NOT in this plan

Restated briefly from §5 of the spec — if the impl agent feels pulled toward any of these, that is a defect in this plan, not an oversight:

- **`compile`-side changes** — item 001 owns `cmd-compile.mjs` and the `--target` write-boundary gate. Item 002 does NOT touch `cmd-compile.mjs`.
- **The `qa-plan-gap-miner` skill** (Phase 0 / Phase 2 / `qa-gap-analyzer` subagent / forbidden-tokens guard / benchmarks fixtures) — **item 003.**
- **The `qa-xf-auditor` subagent, QPO Phase 4.5 wiring**, Phase 0 `--exclude-type cross_functional` integration into QPO, `FQPO_XF_AUDIT_ENABLED` env flag, `--no-xf-audit` CLI flag, `xf_audit_summary` in `run.json` — **item 004.** Item 002 ships the retrieve flags; item 004 calls them.
- **Post-Phase-5b reconciliation, `xf_audit_feedback.jsonl` emission, QPO `noFeatureCoupling.test.mjs`** — **item 005.**
- **LLM-driven retrieval, embeddings, semantic search, ranking-by-meaning** — explicitly forbidden by ADR-0002. The retrieval path is deterministic token-bag overlap, full stop.
- **Strict frontmatter validation** (enforcing `tier` ∈ `{universal, domain_tagged}`, validating `applies_to_keywords[]` shape beyond "is-array-of-strings", validating `minimum_keyword_overlap` ≥ 1 at parse time). That validation belongs at promotion-time (item 004 Phase 4.5 ingestion validator).
- **Touching `tagRegistry.mjs`, `wikilinkResolver.mjs`, `articleCompiler.mjs`, `compilePromptBuilder.mjs`, `fuse*.mjs`, `mergeDetector.mjs`, `advisory.mjs`, `knowledgeInjector.mjs`, `rawCollector.mjs`, `indexRenderer.mjs`** — none of these are on the retrieval path.
- **Renaming or repackaging the existing `retrieve` API** — additive only. The exported signature `retrieve(knowledgeDir, query, opts)` keeps the same positional shape.
- **Migrating any existing article** — no article on disk has XF frontmatter today; the retrieval engine returns an empty reservoir deterministically (AC-WR-7).
- **A `--status` flag** — the source spec §6.2 example shows `--status published`, but Phase 4.5 always wants published articles and the existing `includeDeprecated` opt already drops deprecated articles. Adding `--status` is a possible follow-up but is NOT required by the spec.

---

**End of plan.** Hand off to the implementation subagent.
