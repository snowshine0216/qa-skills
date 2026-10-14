import { describe, it, expect } from 'vitest'
import {
  parseXfArticleBody,
  normalizeAppliesToKeywords,
  normalizeTargetCategory,
  CANONICAL_TARGET_CATEGORIES,
  TARGET_CATEGORY_ALIASES,
} from '../../lib/xf-reservoir/xfArticleFrontmatter.mjs'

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
  it('accepts X-Func as a canonical target_category (ADR 0037)', () => {
    expect(CANONICAL_TARGET_CATEGORIES).toContain('X-Func')
    expect(normalizeTargetCategory('X-Func')).toEqual({ value: 'X-Func', error: null })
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
