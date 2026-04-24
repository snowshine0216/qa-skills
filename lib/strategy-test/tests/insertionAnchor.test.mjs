// lib/strategy-test/tests/insertionAnchor.test.mjs
import { describe, it, expect } from 'vitest'
import {
  findSnippetSections,
  computeInsertionIndex,
  insertSectionAtIndex,
} from '../insertionAnchor.mjs'

const scaffoldOnly = `Purpose: x
Related: ./README.md

`

const withOneSnippet = `Purpose: x
Related: ./README.md

## Alpha

\`\`\`text
a
\`\`\`

Why: w
Evidence: e

`

const snippetThenHeading = `${withOneSnippet}## Other non-snippet heading

Some paragraph.
`

const noHeaderBlock = `Just some text

## Non-snippet heading
`

describe('findSnippetSections', () => {
  it('finds the one complete snippet section', () => {
    const sections = findSnippetSections(withOneSnippet)
    expect(sections).toHaveLength(1)
  })

  it('does not classify a partial section (missing Evidence) as a snippet section', () => {
    const partial = `${scaffoldOnly}## Alpha\n\n\`\`\`text\na\n\`\`\`\n\nWhy: w\n`
    expect(findSnippetSections(partial)).toHaveLength(0)
  })
})

describe('computeInsertionIndex', () => {
  it('scaffold-only: inserts after header block', () => {
    const idx = computeInsertionIndex(scaffoldOnly)
    const lines = scaffoldOnly.split('\n')
    expect(lines[idx - 1]).toBe('')  // blank line ending header block
  })

  it('existing snippet: inserts after last snippet section', () => {
    const idx = computeInsertionIndex(withOneSnippet)
    const lines = withOneSnippet.split('\n')
    // Should be right after Evidence + blank line
    expect(lines[idx - 1]).toBe('')
    expect(lines[idx - 2]).toBe('Evidence: e')
  })

  it('non-snippet heading after snippets: inserts between them', () => {
    const idx = computeInsertionIndex(snippetThenHeading)
    const lines = snippetThenHeading.split('\n')
    expect(lines[idx]).toBe('## Other non-snippet heading')
  })

  it('no header block, non-snippet heading present: inserts before heading', () => {
    const idx = computeInsertionIndex(noHeaderBlock)
    const lines = noHeaderBlock.split('\n')
    expect(lines[idx]).toBe('## Non-snippet heading')
  })

  it('empty or headerless content: inserts at EOF', () => {
    expect(computeInsertionIndex('plain text\n')).toBe(2)
  })
})

describe('insertSectionAtIndex', () => {
  it('splices a section at the boundary', () => {
    const out = insertSectionAtIndex('a\nb\nc\n', 1, 'X\n')
    expect(out).toBe('a\nX\nb\nc\n')
  })
})
