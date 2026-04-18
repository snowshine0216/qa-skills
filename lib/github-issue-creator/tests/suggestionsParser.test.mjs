import { describe, it, expect } from 'vitest'
import { parseSuggestions } from '../suggestionsParser.mjs'

const md = [
  '# Improvements',
  '',
  '## 1. Stage 7 dominates wall clock',
  '',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: significant',
  'suggested_issue_title: qa-browser-test — batch scenario dispatch',
  '-->',
  '',
  '**Finding:** foo',
  '**Suggestion:** bar',
  '',
  '## 2. Dep classification retries',
  '',
  '<!-- suggestion-meta',
  'category: reliability',
  'severity: minor',
  'suggested_issue_title: Reduce dep retry count',
  '-->',
  '',
  'body two',
  '',
].join('\n')

describe('parseSuggestions', () => {
  it('returns an ordered array of {number, title, meta, body}', () => {
    const list = parseSuggestions(md)
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({
      number: 1,
      title: 'Stage 7 dominates wall clock',
      meta: {
        category: 'performance',
        severity: 'significant',
        suggested_issue_title: 'qa-browser-test — batch scenario dispatch',
      },
    })
    expect(list[0].body).toContain('**Finding:** foo')
    expect(list[1].number).toBe(2)
    expect(list[1].meta.severity).toBe('minor')
  })

  it('returns empty array when no suggestions', () => {
    expect(parseSuggestions('# Improvements\n\nNo findings.\n')).toEqual([])
  })

  it('skips malformed suggestion-meta blocks with a warning field', () => {
    const bad = [
      '## 1. Missing meta',
      '',
      '**Finding:** nothing',
      '',
    ].join('\n')
    expect(parseSuggestions(bad)).toEqual([])
  })
})
