// lib/strategy-test/tests/relatedLinks.test.mjs
import { describe, it, expect } from 'vitest'
import {
  parseRelatedLine,
  mergeRelatedTokens,
  renderRelatedLine,
  updateRelatedInContent,
} from '../relatedLinks.mjs'

describe('parseRelatedLine', () => {
  it('returns [] for "Related:"', () => {
    expect(parseRelatedLine('Related:')).toEqual([])
  })
  it('splits on whitespace after the prefix', () => {
    expect(parseRelatedLine('Related: ./README.md ./child-a.md')).toEqual(['./README.md', './child-a.md'])
  })
})

describe('mergeRelatedTokens', () => {
  it('dedupes and sorts lexicographically', () => {
    expect(mergeRelatedTokens(['./b.md', './a.md'], ['./a.md', './c.md']))
      .toEqual(['./a.md', './b.md', './c.md'])
  })
})

describe('renderRelatedLine', () => {
  it('renders empty as "Related:"', () => {
    expect(renderRelatedLine([])).toBe('Related:')
  })
  it('joins tokens with a single space', () => {
    expect(renderRelatedLine(['./a.md', './b.md'])).toBe('Related: ./a.md ./b.md')
  })
})

describe('updateRelatedInContent', () => {
  it('updates an existing Related: line in place, sorted + deduped', () => {
    const content = 'Purpose: x\nRelated: ./b.md\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md', './b.md']))
      .toBe('Purpose: x\nRelated: ./a.md ./b.md\n\nbody\n')
  })

  it('inserts after Purpose: when no Related: exists', () => {
    const content = 'Purpose: x\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md']))
      .toBe('Purpose: x\nRelated: ./a.md\n\nbody\n')
  })

  it('prepends when neither Purpose: nor Related: exist', () => {
    const content = 'body only\n'
    expect(updateRelatedInContent(content, ['./a.md']))
      .toBe('Related: ./a.md\nbody only\n')
  })

  it('is a no-op when no additions supplied and line already exists', () => {
    const content = 'Purpose: x\nRelated: ./a.md\nbody\n'
    expect(updateRelatedInContent(content, [])).toBe(content)
  })
})
