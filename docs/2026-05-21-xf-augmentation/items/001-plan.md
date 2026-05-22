# Item 001 Implementation Plan — Wiki catalog + `type: cross_functional` schema

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open `strategy-knowledge` to a third article kind (`type: cross_functional`) by extending the frontmatter helper enum, the catalog builder scan, the `compile` write-boundary gate, and the on-disk templates — without changing the behavior of any existing `type: domain` / `type: operational` article.

**Architecture:** Three pure-ish lib modules plus a CLI entry get small additive edits; the on-disk `knowledge/cross_functional/` tree appears with two underscore-prefixed templates (excluded from the catalog scan); five new test files (three new + two extending existing pairs allowed by spec §3) drive every change red→green. No new dependencies; no new classes; no changes to `catalogWriter`, `indexRenderer`, `cmd-retrieve`, or `cmd-reindex` (the new type rides through them transparently).

**Tech Stack:** Node 22 ESM, vitest, hand-rolled YAML subset parser, `node:fs` / `node:path` / `node:crypto`. No external runtime deps.

**Backlog item:** 001 of 5 — see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md), [001-spec](001-spec.md).

---

## 0. Decisions resolved upfront

These two open questions from spec §6 are pre-decided so the impl agent does NOT re-litigate them.

- **OQ-1 → Underscore-prefix exclusion in catalog builder (NOT "make `_template.md` parse cleanly").** Reasoning: a one-line `.filter(f => !f.startsWith('_'))` in `catalogBuilder.mjs` is simpler than bending the §4.1 nested-YAML template into the parser's inline-array subset, generalises to any future `_*.md` operator file, and keeps the parser minimal. Spec §6 question 1 records this as the recommended route. The impl agent confirmed by scanning `catalogBuilder.mjs:28-30` that today's filter is `.endsWith('.md')` only — adding the `_` exclusion is purely additive.
- **OQ-2 → `--target` is a write-side GATE, not a routing input.** Reasoning: the flag is consumed and validated at argument parsing in `cmd-compile.mjs`, then dropped — it is NEVER passed through to `runOrchestratorEmit()`, `buildCompilePrompt()`, `buildCompileManifest()`, or any other downstream function. The compile flow continues to infer the destination subdir from the LLM-produced article's frontmatter `type:` exactly as today. Routing-by-flag has no consumer in items 002–005 and would expand surface area. Spec §6 question 2 records this as the chosen route.

---

## 1. Pre-implementation reads

Before touching any file, the impl agent reads — each exactly once, top to bottom:

1. **`docs/2026-05-21-xf-augmentation/items/001-spec.md`** — the AC-numbered contract. Every step below maps back to an AC ID; the AC matrix in §4 below is exhaustive.
2. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §4 (lines ~92-200), §7.1 (lines ~499-512), §8.1 row "Write-boundary" (line ~602)** — for the frontmatter shape that `_template.md` must mirror and the exact phrasing of the write-boundary rule.
3. **`docs/adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md`** — confirms only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`.
4. **`docs/adr/0003-xf-article-authoring-contract.md`** — Rule 2 governs the cross-cut AC variant template (AC-FS-4).
5. **`skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` (all 150 lines)** — note the permissive parser (no schema validation, line-based YAML subset; `parseValue` handles bare/double-quoted/inline-array). The AC-FM-4 helper is additive — do NOT touch `parse` / `serialize`.
6. **`skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs` (all 113 lines)** — the iteration to extend is at line 24 (`for (const type of ['domain', 'operational'])`); the missing-dir tolerance pattern is at lines 25-27 (`if (!existsSync(dir)) continue`); the file-filter to extend is at line 30 (`readdirSync(dir).filter(f => f.endsWith('.md')).sort()`); the entry-emission shape is at lines 66-77 — preserve key order to keep `JSON.stringify(entries)` byte-stable for the AC-CB-4 round-trip hash invariant.
7. **`skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` (all 179 lines)** — note the arg-parse loop at lines 39-46 (this is where `--target` parsing lands); the `runOrchestratorEmit()` call at line 175 (this is the side-effect boundary the rejection must fire BEFORE); the `usage()` function at lines 24-31 (mirror its docstring style when adding the `--target` line).
8. **`skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` (all 22 lines) — READ-ONLY context.** Confirms that whatever `buildCatalog` returns rides through serialization unchanged; nothing here needs to be touched.
9. **One existing test for conventions: `skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs` (all 67 lines)** — establishes the `spawnSync(NODE, [CMD, ...args], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })` pattern reused in AC-T-3.
10. **`skills/strategy-knowledge/scripts/run.sh` (all 79 lines) — READ-ONLY context.** Confirms that `run.sh compile "$@"` forward-passes flags transparently, so `--target` reaches `cmd-compile.mjs` without any change to `run.sh`. No edits to this file.
11. **`CLAUDE.md` at repo root** — re-read the FP-style, TDD, test location (`skills/<name>/scripts/test/`), and mocking-discipline sections.

---

## 2. Numbered execution steps

Strict ordering: 2.1 (TDD red phase — write all three new test files first and confirm they fail) lands before any production code in 2.2–2.5. 2.6 is the final green-phase verification commit.

---

### Step 2.1: TDD red phase — author all three test files and confirm they fail

**Files (create only — no modifications to existing test files):**
- Create: `skills/strategy-knowledge/scripts/test/articleFrontmatter.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs`

**Why all three at once:** the spec mandates TDD with no implementation before failing tests exist. Authoring all three test files in one commit, watching the run go red, then implementing in 2.2–2.5 keeps the red→green boundary clean and visible in git history.

- [ ] **Step 2.1.1: Write `articleFrontmatter.test.mjs`** covering AC-FM-1..4 + AC-T-1.

```javascript
// skills/strategy-knowledge/scripts/test/articleFrontmatter.test.mjs
import { describe, it, expect } from 'vitest'
import { parse, serialize, ARTICLE_TYPES, isValidArticleType } from '../lib/articleFrontmatter.mjs'

describe('articleFrontmatter — cross_functional type (AC-FM-1, AC-FM-2)', () => {
  it('parses type: cross_functional with no warning or error', () => {
    const md = '---\ntype: cross_functional\ntitle: P\n---\nbody'
    const { frontmatter, body } = parse(md)
    expect(frontmatter.type).toBe('cross_functional')
    expect(body).toBe('body')
  })

  it('round-trips a cross_functional object byte-identically through parse(serialize(...))', () => {
    const original = { type: 'cross_functional', title: 'P', tags: ['a', 'b'] }
    const serialized = serialize(original, '\nbody\n')
    const { frontmatter } = parse(serialized)
    expect(frontmatter).toEqual(original)
  })
})

describe('articleFrontmatter — backward compatibility (AC-FM-3)', () => {
  it('parses type: domain identically to today', () => {
    const md = '---\ntype: domain\ntitle: Login\ntags: [login, auth]\n---\n\n# body\n'
    const { frontmatter, body } = parse(md)
    expect(frontmatter).toEqual({ type: 'domain', title: 'Login', tags: ['login', 'auth'] })
    expect(body).toBe('\n# body\n')
  })

  it('parses type: operational identically to today', () => {
    const md = '---\ntype: operational\ntitle: Sess\n---\nx'
    const { frontmatter } = parse(md)
    expect(frontmatter.type).toBe('operational')
  })

  it('serializes a domain article byte-identically through parse(serialize(...))', () => {
    const original = { type: 'domain', title: 'Login', tags: ['login'] }
    const round = parse(serialize(original, 'body\n')).frontmatter
    expect(round).toEqual(original)
  })
})

describe('articleFrontmatter — ARTICLE_TYPES + isValidArticleType (AC-FM-4, AC-T-1)', () => {
  it('exports ARTICLE_TYPES as the canonical frozen enum', () => {
    expect(ARTICLE_TYPES).toEqual(['domain', 'operational', 'cross_functional'])
    expect(Object.isFrozen(ARTICLE_TYPES)).toBe(true)
  })

  it('isValidArticleType accepts the three canonical values', () => {
    expect(isValidArticleType('domain')).toBe(true)
    expect(isValidArticleType('operational')).toBe(true)
    expect(isValidArticleType('cross_functional')).toBe(true)
  })

  it('isValidArticleType rejects unknown / nullish values', () => {
    expect(isValidArticleType('foo')).toBe(false)
    expect(isValidArticleType(undefined)).toBe(false)
    expect(isValidArticleType(null)).toBe(false)
    expect(isValidArticleType('')).toBe(false)
  })
})
```

- [ ] **Step 2.1.2: Write `catalogBuilder.test.mjs`** covering AC-CB-1..5 + AC-FS-3 + AC-T-2.

Use `mkdtempSync` real temp dirs per CLAUDE.md mocking rules.

```javascript
// skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCatalog } from '../lib/catalogBuilder.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'catalog-builder-xf-'))
}

describe('catalogBuilder — cross_functional scan (AC-CB-1, AC-CB-2)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('scans knowledge/cross_functional/ alongside domain/ and operational/', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'xf-reentry.md'),
      '---\ntype: cross_functional\ntitle: Reentry\n---\nbody')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional')
    expect(catalog.entries[0].body_path).toBe('cross_functional/xf-reentry.md')
    expect(warnings).toEqual([])
  })

  it('tolerates a missing cross_functional/ directory silently (no warning)', async () => {
    // No cross_functional/ on disk.
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'a.md'),
      '---\ntype: domain\ntitle: A\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(warnings).toEqual([])
  })
})

describe('catalogBuilder — unrecognized type warning (AC-CB-3)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('warns on an unrecognized frontmatter type and falls back to subdir name', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'x.md'),
      '---\ntype: not_a_real_type\ntitle: X\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional') // fell back to subdir
    expect(warnings.some(w => w.includes('cross_functional/x.md') && w.includes('not_a_real_type'))).toBe(true)
  })
})

describe('catalogBuilder — backward compat content_hash invariant (AC-CB-4)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('produces identical entries + content_hash for a domain+operational-only tree (no cross_functional dir present)', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'operational'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\ntags: [t]\n---\nbody d')
    writeFileSync(join(kb, 'operational', 'o.md'),
      '---\ntype: operational\ntitle: O\ntags: [t]\n---\nbody o')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(2)
    expect(catalog.entries.map(e => e.slug).sort()).toEqual(['d', 'o'])
    expect(catalog.content_hash).toMatch(/^[a-f0-9]{32}$/)
    // Re-run on the same tree → same hash (determinism).
    const { catalog: again } = await buildCatalog(kb)
    expect(again.content_hash).toBe(catalog.content_hash)
  })
})

describe('catalogBuilder — slug collision warning (AC-CB-5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('emits a warning naming both body_paths and still indexes both entries', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'foo.md'),
      '---\ntype: domain\ntitle: D-foo\n---\n')
    writeFileSync(join(kb, 'cross_functional', 'foo.md'),
      '---\ntype: cross_functional\ntitle: X-foo\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries.filter(e => e.slug === 'foo')).toHaveLength(2)
    const collisionWarning = warnings.find(w => w.includes('foo') && w.includes('domain/foo.md') && w.includes('cross_functional/foo.md'))
    expect(collisionWarning).toBeTruthy()
    // Deterministic scan order: domain before cross_functional.
    const idxs = catalog.entries.map((e, i) => ({ p: e.body_path, i })).filter(x => x.p.endsWith('foo.md'))
    expect(idxs[0].p).toBe('domain/foo.md')
    expect(idxs[1].p).toBe('cross_functional/foo.md')
  })
})

describe('catalogBuilder — underscore-prefix exclusion (AC-FS-3)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('excludes _template.md and any other _-prefixed .md from the catalog', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', '_template.md'),
      '---\ntype: cross_functional\ntitle: Template\n---\n')
    writeFileSync(join(kb, 'cross_functional', '_template_cross_cut_ac.md'),
      '---\ntype: cross_functional\ntitle: Template2\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(0)
    expect(warnings).toEqual([])
  })
})
```

- [ ] **Step 2.1.3: Write `cmd-compile.target.test.mjs`** covering AC-CC-1..6 + AC-T-3.

Use `spawnSync(process.execPath, [CMD, ...args])` per the existing `cmd-compile.test.mjs` pattern at line 29.

```javascript
// skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-compile.mjs')
const NODE = process.execPath

function setupKb() {
  const root = mkdtempSync(join(tmpdir(), 'cmd-compile-target-'))
  const kb = join(root, 'kb')
  mkdirSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-1'), { recursive: true })
  mkdirSync(join(kb, 'operational'), { recursive: true })
  writeFileSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-1', 'lessons_learned.md'), '# x')
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return { root, kb }
}

describe('cmd-compile --target gate (AC-CC-1..6, AC-T-3)', () => {
  it('AC-CC-2 + AC-CC-5: --target cross_functional exits 2 with stderr message before any side effect', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'cross_functional',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--target cross_functional is not writable via compile')
      expect(r.stderr).toContain('qa-plan-gap-miner')
      expect(r.stderr).toContain('ADR-0001')
      // No manifest must have been written.
      const rawRunDir = join(kb, 'raw', 'qa-browser-test', 'BCIN-1')
      const files = readdirSync(rawRunDir)
      expect(files.includes('spawn_manifest_compile.json')).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-4: --target foo exits 2 with the canonical "must be one of" message', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'foo',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--target must be one of domain, operational, cross_functional')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1 + AC-CC-3: --target domain proceeds and emits a manifest as before', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'domain',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1 + AC-CC-3: --target operational proceeds and emits a manifest', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'operational',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1: absence of --target preserves today\'s behavior (manifest emitted, exit 0)', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-6: --help documents --target with the accepted values and the rejection rule', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/--target/)
    expect(r.stdout).toMatch(/cross_functional/)
    // Documents the rejection
    expect(r.stdout.toLowerCase()).toMatch(/reject|not writable|gap-miner/)
  })
})
```

- [ ] **Step 2.1.4: Run the suite to confirm the new tests fail (red phase)**

Run: `cd skills/strategy-knowledge && npm test`

Expected:
- `articleFrontmatter.test.mjs` fails with `ImportError: ARTICLE_TYPES is not exported` (or similar) — file not yet patched.
- `catalogBuilder.test.mjs` fails on the cross_functional scan, the warning, the slug-collision warning, and the underscore-prefix exclusion — module not yet patched.
- `cmd-compile.target.test.mjs` fails on every `--target` case — flag not yet recognized.
- **Every other existing test file remains green.** If any pre-existing test goes red, stop and report — that's a defect in the test fixtures, not in the impl.

- [ ] **Step 2.1.5: Commit the red phase**

```bash
git add skills/strategy-knowledge/scripts/test/articleFrontmatter.test.mjs \
        skills/strategy-knowledge/scripts/test/catalogBuilder.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs
git commit -m "test(strategy-knowledge): red-phase tests for cross_functional type, --target gate, _-prefix exclusion (item 001)"
```

---

### Step 2.2: Frontmatter validator — `ARTICLE_TYPES` + `isValidArticleType`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` (add ~10 lines at the bottom; keeps file under 200 lines per AC-X-3).

**Touches:** end of file (after the existing `needsQuoting` helper). Do NOT modify `parse`, `serialize`, `parseYamlBlock`, `parseValue`, `unquote`, `serializeValue`, or `needsQuoting` — backward compatibility (AC-FM-3) depends on byte-identical behavior of those.

**Code intent:**
- Export a top-level constant `ARTICLE_TYPES` whose value is `Object.freeze(['domain', 'operational', 'cross_functional'])`. The exact order matters: it's the source of truth used by `catalogBuilder.mjs` to iterate subdirs (step 2.3) and by `cmd-compile.mjs` to validate `--target` (step 2.4).
- Export a pure helper `isValidArticleType(value)` whose body is `return ARTICLE_TYPES.includes(value)`. Single-line. Pure. Total — no throws.
- JSDoc on the helper:

```javascript
/**
 * Canonical list of supported article types. Frozen — consumers must not mutate.
 * Source of truth for the catalog builder's scan order and the compile-target validator.
 */
export const ARTICLE_TYPES = Object.freeze(['domain', 'operational', 'cross_functional'])

/**
 * Pure predicate: is value one of the supported article types?
 * Returns false for undefined / null / unknown strings without throwing.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidArticleType(value) {
  return ARTICLE_TYPES.includes(value)
}
```

**Tests:** AC-FM-1, AC-FM-2, AC-FM-3 (already pass via `parse`/`serialize` untouched — assert by NOT editing them); AC-FM-4, AC-T-1.

**Verification:**

- [ ] **Step 2.2.1: Apply the edit, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/articleFrontmatter.test.mjs`

Expected: all assertions in `articleFrontmatter.test.mjs` PASS.

- [ ] **Step 2.2.2: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs
git commit -m "feat(strategy-knowledge): export ARTICLE_TYPES + isValidArticleType helper (item 001 AC-FM-4)"
```

---

### Step 2.3: Catalog builder — iterate cross_functional, add _-prefix filter, add type / collision warnings

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`.

**Touches:**
- Line 10 (import): add `isValidArticleType` to the existing `{ parse }` named-import from `./articleFrontmatter.mjs`. Resulting import: `import { parse, isValidArticleType, ARTICLE_TYPES } from './articleFrontmatter.mjs'`.
- Line 24 (iteration): change `for (const type of ['domain', 'operational'])` to `for (const type of ARTICLE_TYPES)`. This is the single mechanical change that adds `cross_functional` to the scan; using the imported enum keeps it tied to the source of truth (no string duplication).
- Line 30 (file filter): change `readdirSync(dir).filter(f => f.endsWith('.md')).sort()` to `readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_')).sort()`. This is the AC-FS-3 / OQ-1 underscore-prefix exclusion.
- Inside the `for (const file of files)` loop, AFTER `if (!frontmatter)` check (around line 54), add: if `frontmatter.type` is set AND `!isValidArticleType(frontmatter.type)`, push a warning `${bodyPath}: unrecognized frontmatter type '${frontmatter.type}' — falling back to subdir-derived type '${type}'`. Do NOT early-continue — the entry is still emitted (per AC-CB-3) with `entry.type` falling back via the existing `String(frontmatter.type || type)` line. NOTE the subtlety: the existing line is `type: String(frontmatter.type || type)` which would keep the unrecognized value. To honor AC-CB-3's "fall back to subdir name" semantics, change that single line inside the entry object to `type: isValidArticleType(frontmatter.type) ? String(frontmatter.type) : type`.
- AFTER the main `for (const type of ARTICLE_TYPES)` loop (after line 79, before `contentHash` is computed), add a slug-collision pass:

```javascript
// AC-CB-5: warn on slug collisions across subdirs; both entries remain in the catalog
// because each has a distinct body_path. Scan order (domain → operational → cross_functional)
// already produced a deterministic ordering above.
const slugCounts = new Map()
for (const e of entries) {
  const list = slugCounts.get(e.slug) || []
  list.push(e.body_path)
  slugCounts.set(e.slug, list)
}
for (const [slug, paths] of slugCounts) {
  if (paths.length > 1) {
    warnings.push(`slug collision: '${slug}' appears in multiple subdirs — ${paths.join(', ')}`)
  }
}
```

**Code intent recap (per AC):**
- AC-CB-1: handled by switching the iteration to `ARTICLE_TYPES`. The existing `if (!existsSync(dir)) continue` at lines 25-27 already provides "missing dir tolerated silently" for the new subdir.
- AC-CB-2: handled by the entry shape at lines 66-77 — `entry.type` derives from `frontmatter.type` when valid, falling back to subdir name. Confirmed by the updated ternary above.
- AC-CB-3: handled by the new warning push + the ternary fallback.
- AC-CB-4: handled by NOT changing the JSON-stringification key order of the entry object, by keeping the subdir scan order deterministic (`ARTICLE_TYPES` order matches today's order plus an append), and because no `cross_functional/` dir exists in the test fixture for AC-CB-4 (the existsSync at line 26 short-circuits). The content_hash for a domain-only-plus-operational-only tree is byte-identical.
- AC-CB-5: handled by the slug-collision pass.
- AC-FS-3: handled by the `!f.startsWith('_')` filter.

**Tests:** AC-CB-1, AC-CB-2, AC-CB-3, AC-CB-4, AC-CB-5, AC-FS-3, AC-T-2 (all in `catalogBuilder.test.mjs`).

**Verification:**

- [ ] **Step 2.3.1: Apply the edits, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/catalogBuilder.test.mjs`

Expected: every assertion in `catalogBuilder.test.mjs` PASSES.

- [ ] **Step 2.3.2: Run the full strategy-knowledge suite to confirm no regression elsewhere (especially `integration.test.mjs` content_hash expectations).**

Run: `cd skills/strategy-knowledge && npm test`

Expected: the entire suite is green except (potentially) `cmd-compile.target.test.mjs` which is still in the red phase until step 2.4.

If any other previously-green test fails here, STOP and report — that signals a backward-compat break (most likely AC-CB-4 was violated by an accidental key-order or scan-order change).

- [ ] **Step 2.3.3: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs
git commit -m "feat(strategy-knowledge): index cross_functional/ subdir with _-prefix exclusion + slug-collision and unrecognized-type warnings (item 001 AC-CB-1..5, AC-FS-3)"
```

---

### Step 2.4: `compile --target` gate — flag parse, validation, early-exit rejection, usage doc

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs`.

**Touches:**
- Line ~15 (imports): extend the `articleCompiler` import block OR add a new line `import { ARTICLE_TYPES, isValidArticleType } from './articleFrontmatter.mjs'`. The new file remains under the AC-X-3 200-line soft limit (179 today + ~25 → ~204; if it crosses 200, leave it — AC-X-3 says "soft target" — but the impl agent should consider extracting nothing because all additions stay tightly coupled to the existing flag-parse loop and would not benefit from extraction). Document the breach in the commit message if it happens.
- Lines 39-46 (arg-parse loop): add one more branch reading the `--target` value into a new `let target = null` declared alongside `source`, `runKey`, `llmOutputFile`, `fuseOutputFile`. Branch: `else if (args[i] === '--target' && args[i + 1]) target = args[++i]`.
- AFTER the existing `if (!source || !runKey)` block (line 48) and the `JIRA_KEY_REGEX` check (lines 53-56), BEFORE any side-effect (`mkdirSync`, `readFileSync`, `runOrchestratorEmit`, `runLegacyInProcess`), add the target validation block:

```javascript
// AC-CC-1..6: --target gate. Validates the flag and rejects writes into cross_functional/.
// The flag is consumed here and NOT passed through to runOrchestratorEmit() — see OQ-2.
if (target !== null) {
  if (!isValidArticleType(target)) {
    console.error(`Error: --target must be one of ${ARTICLE_TYPES.join(', ')}`)
    process.exit(2)
  }
  if (target === 'cross_functional') {
    console.error('Error: --target cross_functional is not writable via compile. The cross_functional namespace is owned by qa-plan-gap-miner (see ADR-0001).')
    process.exit(2)
  }
  // target === 'domain' or 'operational' → no behavior change today; gate-only per OQ-2.
}
```

- Lines 24-31 (`usage()`): add lines documenting `--target`:

```javascript
function usage() {
  console.log('Usage: cmd-compile.mjs <knowledge-dir> --source <skill> --run <key> [--target <type>] [--llm-output <file>]')
  console.log('')
  console.log('Modes:')
  console.log('  SPAWN_BRIDGE=orchestrator (no --llm-output): emit spawn manifest, exit 0')
  console.log('  SPAWN_BRIDGE=orchestrator + --llm-output <file>: validate and write article')
  console.log('  SPAWN_BRIDGE=claude|codex|<binary>: legacy in-process compile (CLI use)')
  console.log('')
  console.log('Options:')
  console.log('  --target <type>   Optional write-target gate: one of domain, operational, cross_functional.')
  console.log('                    --target cross_functional is REJECTED (exit 2); that namespace is owned')
  console.log('                    by qa-plan-gap-miner (see ADR-0001).')
}
```

**Code intent recap (per AC):**
- AC-CC-1: handled by the new `--target` parse branch + the usage line.
- AC-CC-2: handled by the `if (target === 'cross_functional')` branch with `process.exit(2)` and the exact error string.
- AC-CC-3: handled implicitly — when `target === 'domain' | 'operational'`, the validation block returns without exiting and execution falls through to the unchanged code path.
- AC-CC-4: handled by the `if (!isValidArticleType(target))` branch with the `must be one of` error.
- AC-CC-5: handled by ordering — the validation block runs at the top of the script (after arg parse, before `bridge`/`if (bridge === 'orchestrator')`). No `mkdirSync` / `writeFileSync` / `runOrchestratorEmit` runs first. The test `cmd-compile.target.test.mjs` asserts `spawn_manifest_compile.json` is NOT created.
- AC-CC-6: handled by the updated `usage()` body.

**Crucially:** the `target` variable is local to the arg-parse scope and is NEVER referenced again after the validation block. It is NOT passed into `runOrchestratorEmit()`, into manifest builders, or into any LLM prompt. Spec OQ-2 confirms this.

**Tests:** AC-CC-1..6, AC-T-3 (all in `cmd-compile.target.test.mjs`).

**Verification:**

- [ ] **Step 2.4.1: Apply the edits, then run the targeted test file.**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-compile.target.test.mjs`

Expected: every assertion in `cmd-compile.target.test.mjs` PASSES.

- [ ] **Step 2.4.2: Run the full suite to confirm `cmd-compile.test.mjs` (the pre-existing test) still passes — AC-T-4 requires zero edits to existing tests.**

Run: `cd skills/strategy-knowledge && npm test`

Expected: the entire suite is green. `cmd-compile.test.mjs` must remain green with zero edits to its assertions (verify via `git diff --stat skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs` — should show no output / no changes).

- [ ] **Step 2.4.3: Commit.**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-compile.mjs
git commit -m "feat(strategy-knowledge): add --target gate to compile (rejects cross_functional, validates enum) (item 001 AC-CC-1..6)"
```

---

### Step 2.5: On-disk templates — `_template.md` and `_template_cross_cut_ac.md`

**Files (create only):**
- Create: `skills/strategy-knowledge/knowledge/cross_functional/_template.md`
- Create: `skills/strategy-knowledge/knowledge/cross_functional/_template_cross_cut_ac.md`

**Note about the parent directory:** `skills/strategy-knowledge/knowledge/` does not exist in this repo today (verified via `ls`). The `_template.md` files implicitly create the `cross_functional/` subdirectory when written; git tracks `cross_functional/` because it has files inside it. No `.gitkeep` needed.

**Code intent — `_template.md`:**

The frontmatter mirrors source spec §4.1 exactly: every documented key present, each value a clearly-marked placeholder. Because the existing line-based YAML parser does NOT understand nested mappings or block-style sequences with nested keys (e.g., `source_evidence: \n  - feature: BCDA-xxx\n    plan_file: ...`), the template uses the inline-array / single-string forms that the parser can handle. This keeps the template parsable IF someone accidentally drops the `_` prefix and re-indexes — and AC-FS-3's `_` exclusion makes parsability moot in normal operation. We belt-and-suspender both routes (the spec accepts either).

Body has exactly two H2 sections per §4.2 — no more.

```markdown
---
# IDENTITY
type: cross_functional
pattern_id: <pattern_id_slug>
title: "<one-line title of the cross-functional pattern>"
status: draft
version: 1
created_at: <YYYY-MM-DD>
created_by: <qa-plan-gap-miner | human>
source_evidence: "<feature_key>: <plan_file_path>; defects=[<DEF-1>, <DEF-2>]; gap=<one-line gap quote>"

# TIERING
tier: <universal | domain_tagged>
applies_to_keywords: [<kw1>, <kw2>, <kw3>]
minimum_keyword_overlap: 2

# APPLICABILITY GUARDS
applies_when: ["<clause-1 in plain English>", "<clause-2>"]
applies_when_logic: any
skip_if: ["<clause-1>", "<clause-2>"]

# COVERAGE TEMPLATE
target_category: "<one of the 10 canonical layers>"
placeholders: ["<see body for full placeholder schema>"]
scenario_template: "<see body for the multi-line scenario template>"
acceptance_invariants: ["<invariant-1>", "<invariant-2>"]
priority_hint: P1

# DEDUPE / EVOLUTION
supersedes: []
related: []
---

## Why this pattern matters

<Plain-English explanation of WHY this is a recurring gap. Often quotes a defect summary
or names the regression mechanism. One paragraph.>

## Worked example

<One worked example drawn from source_evidence, with the exact gap quote from the gap-miner
("plan tested X but not Y; DEF-N lives in Y"). One paragraph.>
```

**Note on the nested-shape fields (`source_evidence`, `placeholders`, `scenario_template`, `acceptance_invariants`):** these are stored as string scalars in the inline form here so the existing parser can read them. The full nested shape from §4.1 is used by `qa-plan-gap-miner` (item 003) when it AUTHORS articles via its own writer — the template is a human-facing reference, not a parsing fixture. The §4.1 nested keys (`source_evidence: - feature: ... plan_file: ...`) ARE documented in the body comments above but represented inline so the file remains a valid markdown document that today's `parse()` can read.

**Code intent — `_template_cross_cut_ac.md`:**

Per §4.1.1 and ADR-0003 Rule 2: cross-cut AC articles substitute `applies_to_scenarios` for `placeholders` and `scenario_template`. The template:

```markdown
---
# IDENTITY
type: cross_functional
pattern_id: <pattern_id_slug>
title: "<one-line title — typically begins with a layer-spanning invariant>"
status: draft
version: 1
created_at: <YYYY-MM-DD>
created_by: <qa-plan-gap-miner | human>
source_evidence: "<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=<one-line gap quote>"

# TIERING
tier: universal
applies_to_keywords: []
minimum_keyword_overlap: 0

# APPLICABILITY GUARDS
applies_when: ["<clause-1>", "<clause-2>"]
applies_when_logic: any
skip_if: ["<clause-1>"]

# CROSS-CUT AC COVERAGE
target_category: "cross-cut AC"
applies_to_scenarios: "priority_min=P1; categories=[EndToEnd, Core Functional Flows, Regression / Known Risks]; exclude_if_scenario_text_matches=[<term-1>, <term-2>]"
acceptance_invariants: ["<invariant text — single line; the auditor anchors this at #xf-<pattern_id>>"]
priority_hint: P1

# DEDUPE / EVOLUTION
supersedes: []
related: []
---

## Why this pattern matters

<Plain-English explanation. One paragraph.>

## Worked example

<Defect-grounded example demonstrating where the cross-cutting AC was missed. One paragraph.>
```

**Tests:** AC-FS-1, AC-FS-2, AC-FS-4 are satisfied by file presence on disk. AC-FS-3 (`_template.md` not appearing in the catalog) is already covered by the test in step 2.1.2.

**Verification:**

- [ ] **Step 2.5.1: Write both files.**

- [ ] **Step 2.5.2: Verify both files parse without crashing under the existing parser:**

Run:
```bash
node -e 'import("./skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs").then(m => {
  const fs = require("fs");
  for (const f of [
    "skills/strategy-knowledge/knowledge/cross_functional/_template.md",
    "skills/strategy-knowledge/knowledge/cross_functional/_template_cross_cut_ac.md",
  ]) {
    const { frontmatter, body } = m.parse(fs.readFileSync(f, "utf8"));
    console.log(f, "type=" + frontmatter.type, "title=" + JSON.stringify(frontmatter.title).slice(0,40));
  }
});'
```

Expected: both files print `type=cross_functional` and a sensible `title=` line; no crash.

- [ ] **Step 2.5.3: Verify the catalog scan excludes them (re-runs AC-FS-3 against the real on-disk tree):**

Run:
```bash
node -e 'import("./skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs").then(async m => {
  const { catalog, warnings } = await m.buildCatalog("skills/strategy-knowledge/knowledge");
  const xf = catalog.entries.filter(e => e.body_path.startsWith("cross_functional/"));
  console.log("xf_entries=" + xf.length, "warnings=" + warnings.length);
});'
```

Expected: `xf_entries=0` (because both files are `_`-prefixed); `warnings=0`.

- [ ] **Step 2.5.4: Commit.**

```bash
git add skills/strategy-knowledge/knowledge/cross_functional/_template.md \
        skills/strategy-knowledge/knowledge/cross_functional/_template_cross_cut_ac.md
git commit -m "feat(strategy-knowledge): add cross_functional/_template.md + _template_cross_cut_ac.md (item 001 AC-FS-1, AC-FS-2, AC-FS-4)"
```

---

### Step 2.6: Green-phase verification + AC-T-4 invariant proof

- [ ] **Step 2.6.1: Run the full strategy-knowledge vitest suite.**

Run: `cd skills/strategy-knowledge && npm test`

Expected: all tests green, including the three new test files. No skipped tests. No `console.warn` from the catalog builder against the real on-disk knowledge tree (because the only on-disk content lives in `_*.md` files, which are excluded).

- [ ] **Step 2.6.2: Prove AC-T-4 invariant — no existing test file was edited.**

Run: `git diff --stat skills/strategy-knowledge/scripts/test/`

Expected: only ADDITIONS for the three new files (`articleFrontmatter.test.mjs`, `catalogBuilder.test.mjs`, `cmd-compile.target.test.mjs`). Zero lines deleted or modified in any other test file. If any existing test file shows a `-N` modification count, STOP and report — the spec forbids edits to existing tests in this item.

- [ ] **Step 2.6.3: Prove AC-X-3 file-size soft target.**

Run: `wc -l skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs skills/strategy-knowledge/scripts/lib/cmd-compile.mjs`

Expected: `articleFrontmatter.mjs` < 170; `catalogBuilder.mjs` < 140; `cmd-compile.mjs` < 210. The `cmd-compile.mjs` figure may slightly exceed 200 because the spec marks the limit "soft" (AC-X-3) — this is acceptable.

- [ ] **Step 2.6.4: Prove AC-X-2 — no new top-level dependency.**

Run: `git diff -- skills/strategy-knowledge/package.json package.json`

Expected: no output (zero changes to either `package.json`).

- [ ] **Step 2.6.5: No additional commit needed here.** This step is purely verification.

---

## 3. Verification commands (run-all)

The impl agent runs this ordered list at the end as a single-pass sanity check before reporting the item complete. Every command's expected output is stated; deviations are blockers.

```bash
# 3.1 Full suite, must be green.
cd skills/strategy-knowledge && npm test
# Expected: all suites pass, including the three new files.

# 3.2 Compile rejects cross_functional with exit 2 and the canonical message.
node skills/strategy-knowledge/scripts/lib/cmd-compile.mjs /tmp/no-such-kb \
  --source qa-browser-test --run BCIN-1 --target cross_functional 2>&1; echo "exit=$?"
# Expected (partial): stderr contains "--target cross_functional is not writable via compile"
# and "qa-plan-gap-miner" and "ADR-0001"; final line: exit=2

# 3.3 Compile rejects an unknown target with exit 2 and the must-be-one-of message.
node skills/strategy-knowledge/scripts/lib/cmd-compile.mjs /tmp/no-such-kb \
  --source qa-browser-test --run BCIN-1 --target foo 2>&1; echo "exit=$?"
# Expected: stderr contains "--target must be one of domain, operational, cross_functional";
# final line: exit=2

# 3.4 ARTICLE_TYPES is frozen and isValidArticleType behaves as documented.
node -e 'import("./skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs").then(m => {
  console.log(m.ARTICLE_TYPES, Object.isFrozen(m.ARTICLE_TYPES),
              m.isValidArticleType("cross_functional"),
              m.isValidArticleType("foo"));
});'
# Expected: [ 'domain', 'operational', 'cross_functional' ] true true false

# 3.5 No existing tests were modified.
git diff --stat skills/strategy-knowledge/scripts/test/ | grep -vE '^\s*skills/strategy-knowledge/scripts/test/(articleFrontmatter|catalogBuilder|cmd-compile\.target)\.test\.mjs' || true
# Expected: no output (or only the three new files showing pure additions).
# Any line referencing another test file is a violation of AC-T-4.

# 3.6 No new package.json dependency.
git diff -- skills/strategy-knowledge/package.json package.json
# Expected: empty diff.

# 3.7 --help documents --target.
node skills/strategy-knowledge/scripts/lib/cmd-compile.mjs --help
# Expected: stdout includes a line for --target with the three accepted values
# and a note about the cross_functional rejection.
```

If ALL seven commands produce the expected output, item 001 is shipped.

---

## 4. Acceptance-criteria coverage matrix

Every AC ID from `001-spec.md` appears exactly once on the left. The "Step" column points at the §2 step that satisfies it; the "Test" column points at the assertion(s) that prove it.

| AC ID    | Step       | Test (file → assertion)                                                                                       |
|----------|------------|---------------------------------------------------------------------------------------------------------------|
| AC-FM-1  | 2.2        | `articleFrontmatter.test.mjs` → "parses type: cross_functional"                                               |
| AC-FM-2  | 2.2        | `articleFrontmatter.test.mjs` → "round-trips a cross_functional object"                                       |
| AC-FM-3  | 2.2        | `articleFrontmatter.test.mjs` → backward-compatibility describe block (3 tests for domain + operational)      |
| AC-FM-4  | 2.2        | `articleFrontmatter.test.mjs` → "exports ARTICLE_TYPES as the canonical frozen enum" + isValidArticleType set |
| AC-CB-1  | 2.3        | `catalogBuilder.test.mjs` → "scans knowledge/cross_functional/" + "tolerates missing dir silently"            |
| AC-CB-2  | 2.3        | `catalogBuilder.test.mjs` → "scans knowledge/cross_functional/" (entry.type assertion)                        |
| AC-CB-3  | 2.3        | `catalogBuilder.test.mjs` → "warns on an unrecognized frontmatter type"                                       |
| AC-CB-4  | 2.3        | `catalogBuilder.test.mjs` → "produces identical entries + content_hash" (determinism re-run)                  |
| AC-CB-5  | 2.3        | `catalogBuilder.test.mjs` → "emits a warning naming both body_paths"                                          |
| AC-FS-1  | 2.5        | Verification 2.5.3 (`xf_entries=0` only because the dir exists with `_`-prefixed files)                       |
| AC-FS-2  | 2.5        | Verification 2.5.2 (`_template.md` parses cleanly)                                                            |
| AC-FS-3  | 2.3 + 2.5  | `catalogBuilder.test.mjs` → "excludes _template.md and any other _-prefixed .md"                              |
| AC-FS-4  | 2.5        | Verification 2.5.2 (`_template_cross_cut_ac.md` parses) + file presence                                       |
| AC-CC-1  | 2.4        | `cmd-compile.target.test.mjs` → "--target domain proceeds" + "--target operational proceeds" + absence test   |
| AC-CC-2  | 2.4        | `cmd-compile.target.test.mjs` → "--target cross_functional exits 2 with stderr message"                       |
| AC-CC-3  | 2.4        | `cmd-compile.target.test.mjs` → "--target domain/operational proceeds and emits a manifest"                   |
| AC-CC-4  | 2.4        | `cmd-compile.target.test.mjs` → "--target foo exits 2 with must-be-one-of"                                    |
| AC-CC-5  | 2.4        | `cmd-compile.target.test.mjs` → "exits 2 ... before any side effect" (asserts no `spawn_manifest_compile.json`) |
| AC-CC-6  | 2.4        | `cmd-compile.target.test.mjs` → "--help documents --target with accepted values and the rejection rule"        |
| AC-T-1   | 2.1.1, 2.2 | `articleFrontmatter.test.mjs` → "Object.isFrozen(ARTICLE_TYPES) === true" assertion                            |
| AC-T-2   | 2.1.2, 2.3 | `catalogBuilder.test.mjs` uses `mkdtempSync` real temp dirs throughout                                        |
| AC-T-3   | 2.1.3, 2.4 | `cmd-compile.target.test.mjs` uses `spawnSync(process.execPath, [CMD, ...])`                                   |
| AC-T-4   | 2.6.2      | `git diff --stat skills/strategy-knowledge/scripts/test/` shows only ADDITIONS                                |
| AC-X-1   | n/a        | No migration: spec records no existing `cross_functional/` content on disk; the parent dir is created fresh   |
| AC-X-2   | 2.6.4      | `git diff -- skills/strategy-knowledge/package.json package.json` empty                                       |
| AC-X-3   | 2.6.3      | `wc -l` on the three modified `.mjs` files; soft target tolerated                                             |

All 26 AC IDs covered exactly once.

---

## 5. What's intentionally NOT in this plan

Restated briefly from §5 of the spec — if the impl agent feels pulled toward any of these, that is a defect in this plan, not an oversight:

- **`cmd-retrieve.mjs` flags** (`--type`, `--exclude-type`, `--min-overlap`, `--include-universal`) — **item 002.** The `--target` flag here is a write-side gate on `compile` only; the read-side type-filtering surface is item 002's responsibility.
- **`qa-plan-gap-miner` skill, `qa-gap-analyzer` subagent** — **item 003.**
- **`qa-xf-auditor` subagent, QPO Phase 4.5 wiring, `FQPO_XF_AUDIT_ENABLED`, `--no-xf-audit`, `xf_audit_summary` in `run.json`** — **item 004.**
- **Post-Phase-5b reconciliation, `xf_audit_feedback.jsonl`, QPO `noFeatureCoupling.test.mjs`** — **item 005.**
- **Strict frontmatter validation** (enforcing `target_category` ∈ 10 canonical layers, validating `placeholders[]` shape, validating `tier` ∈ {universal, domain_tagged}). That belongs at promotion-time / Phase 4.5 ingestion — **item 004.** This item only adds the type enum + the helper.
- **Curating the body of `_template.md` beyond two H2 sections** — Stage B, out of scope for the whole autodev run.
- **Migrating any existing article** — none exists with `type: cross_functional` yet.
- **Touching `catalogWriter.mjs`, `indexRenderer.mjs`, `cmd-reindex.mjs`, `cmd-retrieve.mjs`** — the new type rides through them transparently, or they are owned by item 002.
- **Adding `--target` to any command other than `compile`** — `reindex` and `retrieve` are separate surfaces; `retrieve` is item 002.

---

**End of plan.** Hand off to the implementation subagent.
