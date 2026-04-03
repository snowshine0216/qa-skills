import { describe, it, expect } from 'vitest'
import { validateMarkdownTables, fixMarkdownTables, validateAndFix } from '../validate-report.mjs'

// ─── validateMarkdownTables ───────────────────────────────────────────────────

describe('validateMarkdownTables — valid tables', () => {
  it('returns valid for a table with a preceding blank line', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(true)
    expect(result.issues).toHaveLength(0)
  })

  it('returns valid for a table at the start of the document', () => {
    const content = [
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(true)
    expect(result.issues).toHaveLength(0)
  })

  it('returns valid for a table following a heading', () => {
    const content = [
      '## Section Title',
      '',
      '| Col A | Col B |',
      '|-------|-------|',
      '| a     | b     |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(true)
    expect(result.issues).toHaveLength(0)
  })

  it('returns valid for consecutive table rows (no blank line required between rows)', () => {
    const content = [
      '| Col A | Col B |',
      '|-------|-------|',
      '| a     | b     |',
      '| c     | d     |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(true)
    expect(result.issues).toHaveLength(0)
  })
})

describe('validateMarkdownTables — missing blank line before table', () => {
  it('reports issue when table follows a list item with no blank line', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(false)
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0].line).toBe(2)
    expect(result.issues[0].description).toMatch(/blank line/i)
  })

  it('reports one issue per table start (not per table row)', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
      '',
      '- **Base URL:** http://other.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc2   | bar.spec  |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(false)
    expect(result.issues).toHaveLength(2)
  })

  it('reports issue when table follows plain paragraph text with no blank line', () => {
    const content = [
      'Some text here.',
      '| Col A | Col B |',
      '|-------|-------|',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(false)
    expect(result.issues[0].line).toBe(2)
  })
})

describe('validateMarkdownTables — invalid separator row', () => {
  it('reports issue when separator row is missing', () => {
    const content = [
      '',
      '| TC ID | Spec File |',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(false)
    expect(result.issues.some(i => i.description.match(/separator/i))).toBe(true)
  })

  it('does not report separator issue for a valid separator with colons', () => {
    const content = [
      '',
      '| Left | Center | Right |',
      '|:-----|:------:|------:|',
      '| a    | b      | c     |',
    ].join('\n')
    const result = validateMarkdownTables(content)
    expect(result.valid).toBe(true)
  })
})

// ─── fixMarkdownTables ────────────────────────────────────────────────────────

describe('fixMarkdownTables', () => {
  it('inserts blank line before table that directly follows a list item', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const fixed = fixMarkdownTables(content)
    expect(fixed).toContain('http://example.com\n\n|')
  })

  it('leaves already-valid content unchanged', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const fixed = fixMarkdownTables(content)
    expect(fixed).toBe(content)
  })

  it('fixes multiple occurrences in the same document', () => {
    const content = [
      '- **Base URL:** http://a.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
      '',
      '- **Base URL:** http://b.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc2   | bar.spec  |',
    ].join('\n')
    const fixed = fixMarkdownTables(content)
    const blankBeforeTableCount = (fixed.match(/\n\n\|/g) || []).length
    expect(blankBeforeTableCount).toBe(2)
  })

  it('does not double-insert blank lines if run twice', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
    ].join('\n')
    const once = fixMarkdownTables(content)
    const twice = fixMarkdownTables(once)
    expect(twice).toBe(once)
  })
})

// ─── validateAndFix ───────────────────────────────────────────────────────────

describe('validateAndFix', () => {
  it('returns fixed=false and iterations=0 for already-valid content', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateAndFix(content)
    expect(result.fixed).toBe(false)
    expect(result.iterations).toBe(0)
    expect(result.content).toBe(content)
    expect(result.remaining).toHaveLength(0)
  })

  it('fixes auto-fixable issues in one iteration', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateAndFix(content)
    expect(result.fixed).toBe(true)
    expect(result.iterations).toBe(1)
    expect(result.remaining).toHaveLength(0)
    // Verify the fixed content passes validation
    expect(validateMarkdownTables(result.content).valid).toBe(true)
  })

  it('reports remaining issues for non-auto-fixable problems', () => {
    // Table with missing separator (can't auto-fix)
    const content = [
      '',
      '| TC ID | Spec File |',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateAndFix(content)
    expect(result.remaining.length).toBeGreaterThan(0)
  })

  it('respects maxIterations parameter', () => {
    const content = [
      '- **Base URL:** http://example.com',
      '| TC ID | Spec File |',
      '|-------|-----------|',
      '| tc1   | foo.spec  |',
    ].join('\n')
    const result = validateAndFix(content, 1)
    expect(result.iterations).toBeLessThanOrEqual(1)
  })
})
