// skills/strategy-knowledge/scripts/test/catalog/catalogBuilder.invariant.test.mjs
//
// Real-corpus invariant tests for the catalog builder (AC-T-2..5 in item 004).
// Unlike the sibling catalogBuilder.{test,xfFields}.test.mjs files which use
// mkdtempSync + synthetic fixtures, these tests resolve the REAL repo-root
// knowledge/ directory via import.meta.url and run buildCatalog against it.
// They fail loudly if a future article introduces a non-canonical `type:`
// value or an `_*.md` filename in knowledge/domain/ or knowledge/operational/.
//
// Path resolution rationale (RD-12 / OQ-6): import.meta.url is stable
// regardless of vitest invocation context (repo-root npm test vs per-skill
// cd skills/strategy-knowledge && npm test). process.cwd() is not.
//
// Missing-dir skip (RD-9 / OQ-19): a stripped-down CI clone without
// knowledge/ populated should not break this suite.

import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'
import { ARTICLE_TYPES } from '../../lib/article-schema/articleFrontmatter.mjs'

// Resolve the repo-root knowledge/ directory. This test file lives at:
//   <repo>/skills/strategy-knowledge/scripts/test/catalog/catalogBuilder.invariant.test.mjs
// so the repo root is five directories up.
const thisFile = fileURLToPath(import.meta.url)
const repoRoot = resolve(thisFile, '../../../../../..')
const knowledgeDir = join(repoRoot, 'knowledge')

const corpusPresent = existsSync(knowledgeDir)
const describeOrSkip = corpusPresent ? describe : describe.skip
const skipReason = corpusPresent
  ? ''
  : ` (knowledge/ absent at ${knowledgeDir} — stripped CI clone? skipping invariant suite)`

describeOrSkip(`catalogBuilder — real-corpus invariants (AC-T-2..5)${skipReason}`, () => {
  it('emits zero warnings against the live knowledge corpus (AC-T-2)', async () => {
    const { catalog, warnings } = await buildCatalog(knowledgeDir)
    // Zero unrecognized-type warnings + zero unreadable-dir warnings means
    // every article's `type:` is canonical and every scanned subdir is readable.
    expect(warnings).toEqual([])
    // Every entry's type belongs to the closed enum ARTICLE_TYPES.
    for (const entry of catalog.entries) {
      expect(ARTICLE_TYPES).toContain(entry.type)
    }
  })

  it('has no _-prefixed .md files in knowledge/domain or knowledge/operational (AC-T-3)', () => {
    // Explicitly skip cross_functional/ — that subdir intentionally holds
    // templates (_template.md, _template_cross_cut_ac.md) by design per
    // item 001 of PR #206. The `_`-prefix filter is operating AS DESIGNED
    // there. The risk this test pins is _*.md files SLIPPING INTO domain/
    // or operational/ where they would silently vanish from search.
    const scannedSubdirs = ['domain', 'operational']
    for (const sub of scannedSubdirs) {
      const dir = join(knowledgeDir, sub)
      if (!existsSync(dir)) continue
      const offenders = readdirSync(dir)
        .filter(f => f.startsWith('_') && f.endsWith('.md'))
      expect(offenders, `unexpected _-prefixed .md in knowledge/${sub}/`).toEqual([])
    }
  })

  it('produces at least one catalog entry from the live knowledge corpus (AC-T-4)', async () => {
    const { catalog } = await buildCatalog(knowledgeDir)
    // Pin "non-empty" (NOT the exact count of 10) so future article adds
    // don't churn this test. The real failure mode this catches is a
    // catalog-builder regression that empties the catalog entirely
    // (e.g. a typo in ARTICLE_TYPES or a bad path-resolution change).
    expect(catalog.entries.length).toBeGreaterThanOrEqual(1)
  })

  it('produces a valid 32-char hex md5 content_hash (AC-T-5)', async () => {
    const { catalog } = await buildCatalog(knowledgeDir)
    // Shape check on the operator-visible invariant. Determinism is
    // already covered by catalogBuilder.test.mjs:60-74 on a temp dir.
    expect(catalog.content_hash).toMatch(/^[a-f0-9]{32}$/)
  })
})
