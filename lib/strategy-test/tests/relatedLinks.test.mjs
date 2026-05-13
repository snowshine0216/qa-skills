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
  it('splits plain whitespace-token form', () => {
    expect(parseRelatedLine('Related: ./README.md ./child-a.md')).toEqual(['./README.md', './child-a.md'])
  })
  it('extracts hrefs from bold markdown-link form', () => {
    expect(parseRelatedLine('**Related:** [./a.md](./a.md), [./b.md](./b.md)'))
      .toEqual(['./a.md', './b.md'])
  })
  it('returns [] for unrecognized lines', () => {
    expect(parseRelatedLine('something else')).toEqual([])
  })
})

describe('mergeRelatedTokens', () => {
  it('dedupes and sorts lexicographically', () => {
    expect(mergeRelatedTokens(['./b.md', './a.md'], ['./a.md', './c.md']))
      .toEqual(['./a.md', './b.md', './c.md'])
  })
})

describe('renderRelatedLine', () => {
  it('renders empty as "**Related:**" by default (bold form)', () => {
    expect(renderRelatedLine([])).toBe('**Related:**')
  })
  it('renders bold markdown links by default', () => {
    expect(renderRelatedLine(['./a.md', './b.md']))
      .toBe('**Related:** [./a.md](./a.md), [./b.md](./b.md)')
  })
  it('renders plain form when explicitly requested', () => {
    expect(renderRelatedLine(['./a.md', './b.md'], 'plain'))
      .toBe('Related: ./a.md ./b.md')
    expect(renderRelatedLine([], 'plain')).toBe('Related:')
  })
})

describe('updateRelatedInContent — preserves existing format', () => {
  it('updates an existing plain Related: line in place', () => {
    const content = 'Purpose: x\nRelated: ./b.md\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md', './b.md']))
      .toBe('Purpose: x\nRelated: ./a.md ./b.md\n\nbody\n')
  })

  it('updates an existing bold **Related:** line in place with markdown links', () => {
    const content = '**Purpose:** x\n**Related:** [./b.md](./b.md)\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md', './b.md']))
      .toBe('**Purpose:** x\n**Related:** [./a.md](./a.md), [./b.md](./b.md)\n\nbody\n')
  })

  it('matches the existing Purpose: format when no Related: exists', () => {
    const plain = updateRelatedInContent('Purpose: x\n\nbody\n', ['./a.md'])
    expect(plain).toBe('Purpose: x\nRelated: ./a.md\n\nbody\n')

    const bold = updateRelatedInContent('**Purpose:** x\n\nbody\n', ['./a.md'])
    expect(bold).toBe('**Purpose:** x\n**Related:** [./a.md](./a.md)\n\nbody\n')
  })

  it('defaults to bold-markdown form when neither Purpose: nor Related: exist', () => {
    const content = 'body only\n'
    expect(updateRelatedInContent(content, ['./a.md']))
      .toBe('**Related:** [./a.md](./a.md)\nbody only\n')
  })

  it('is a no-op when no additions supplied and line already exists', () => {
    const content = 'Purpose: x\nRelated: ./a.md\nbody\n'
    expect(updateRelatedInContent(content, [])).toBe(content)
  })
})
