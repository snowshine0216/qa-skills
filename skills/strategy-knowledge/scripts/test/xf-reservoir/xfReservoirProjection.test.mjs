import { describe, it, expect } from 'vitest'
import { projectXfReservoirArticle, projectXfReservoirArticles } from '../../lib/xf-reservoir/xfReservoirProjection.mjs'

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

describe('projectXfReservoirArticle — operation_class (A1)', () => {
  it('coerces operation_class array from frontmatter', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'priority_hint: P1', 'priority_hint: P1\noperation_class: [copy, move]')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toBe(null)
    expect(r.entry.operation_class).toEqual(['copy', 'move'])
  })
  it('defaults operation_class to [] when absent from frontmatter', () => {
    const r = projectXfReservoirArticle(ARTICLE_FULL)
    expect(r.error).toBe(null)
    expect(r.entry.operation_class).toEqual([])
  })
  it('coerces operation_class scalar to one-item array', () => {
    const a = withFrontmatter(ARTICLE_FULL, 'priority_hint: P1', 'priority_hint: P1\noperation_class: copy')
    const r = projectXfReservoirArticle(a)
    expect(r.error).toBe(null)
    expect(r.entry.operation_class).toEqual(['copy'])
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
