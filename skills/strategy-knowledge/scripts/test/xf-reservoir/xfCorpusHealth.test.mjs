// Corpus health test for knowledge/cross_functional/*.md.
// Driven by the SAME shared helper (xfArticleFrontmatter) as the catalog
// builder and reservoir projection, so the three contracts cannot drift.
// Uses the existing lightweight frontmatter parser (NEVER ad-hoc string parsing).

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseXfArticleBody, normalizeAppliesToKeywords, normalizeTargetCategory } from '../../lib/xf-reservoir/xfArticleFrontmatter.mjs'
import { projectXfReservoirArticle } from '../../lib/xf-reservoir/xfReservoirProjection.mjs'

const XF_DIR = resolve(import.meta.dirname, '../../../../../knowledge/cross_functional')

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
