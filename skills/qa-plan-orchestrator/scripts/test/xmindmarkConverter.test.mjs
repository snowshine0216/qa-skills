// Unit tests for skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs
// Each test exercises one rule from the design spec
// (docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md).
import { describe, it, expect } from 'vitest'
import { convertMarkdownToXmindmark } from '../lib/xmindmarkConverter.mjs'

describe('convertMarkdownToXmindmark', () => {
  describe('rule 1 — H1 first line becomes central topic', () => {
    it('strips the leading "# " from a top-level heading', () => {
      const result = convertMarkdownToXmindmark('# Feature QA Plan')
      expect(result).toBe('Feature QA Plan')
    })

    it('does not strip "#" without a trailing space', () => {
      const result = convertMarkdownToXmindmark('#NotAHeading')
      // Falls through rule 7; no `* ` to rewrite, so line passes through.
      expect(result).toBe('#NotAHeading')
    })

    it('does not match H2 lines', () => {
      const result = convertMarkdownToXmindmark('## Section')
      // Rule 2 path: blank line + `- Section`.
      expect(result).toBe('\n- Section')
    })
  })

  describe('rule 2 — H2 promotes to root topic', () => {
    it('inserts a blank line and a leading "- "', () => {
      const result = convertMarkdownToXmindmark('## Core Functional Flows')
      expect(result).toBe('\n- Core Functional Flows')
    })

    it('trims trailing whitespace from the heading text', () => {
      const result = convertMarkdownToXmindmark('## Core Flows   ')
      expect(result).toBe('\n- Core Flows')
    })
  })

  describe('rule 3 — H3 becomes a 4-space-indented subtopic', () => {
    it('emits exactly four leading spaces', () => {
      const result = convertMarkdownToXmindmark('### Sub')
      expect(result).toBe('    - Sub')
    })

    it('trims the heading text', () => {
      const result = convertMarkdownToXmindmark('### Sub   ')
      expect(result).toBe('    - Sub')
    })
  })

  describe('rule 4 — bare "---" is dropped', () => {
    it('drops a standalone separator line', () => {
      const result = convertMarkdownToXmindmark('a\n---\nb')
      expect(result).toBe('a\nb')
    })

    it('drops a separator surrounded by blank lines', () => {
      const result = convertMarkdownToXmindmark('a\n\n---\n\nb')
      expect(result).toBe('a\n\n\nb')
    })
  })

  describe('rule 5 — markdown table rows are dropped', () => {
    it('drops data rows', () => {
      const result = convertMarkdownToXmindmark('before\n| col1 | col2 |\nafter')
      expect(result).toBe('before\nafter')
    })

    it('drops alignment rows', () => {
      const result = convertMarkdownToXmindmark('|---|---|\n')
      expect(result).toBe('')
    })
  })

  describe('rule 6 — top-level **Key:** value rewrite', () => {
    it('rewrites a top-level bold-key line to a "- Key: value" topic', () => {
      const result = convertMarkdownToXmindmark('**Feature:** BCIN-7624')
      expect(result).toBe('- Feature: BCIN-7624')
    })

    it('wraps bare URLs in [L:url]', () => {
      const result = convertMarkdownToXmindmark('**Link:** https://example.com/page')
      expect(result).toBe('- Link: [L:https://example.com/page]')
    })

    it('strips trailing ": " when the value is empty', () => {
      const result = convertMarkdownToXmindmark('**Feature:** ')
      expect(result).toBe('- Feature')
    })

    it('does not rewrite when the line is indented (any leading whitespace)', () => {
      const indented = '  **Feature:** indented'
      const result = convertMarkdownToXmindmark(indented)
      expect(result).toBe(indented)
    })

    it('does not rewrite when the line begins with a tab', () => {
      const tabbed = '\t**Feature:** tabbed'
      const result = convertMarkdownToXmindmark(tabbed)
      expect(result).toBe(tabbed)
    })
  })

  describe('rule 7 — leading "* " bullets become "- " bullets at any indent', () => {
    it('rewrites a top-level bullet', () => {
      const result = convertMarkdownToXmindmark('* item')
      expect(result).toBe('- item')
    })

    it('rewrites a deeply indented bullet', () => {
      const result = convertMarkdownToXmindmark('        * deep')
      expect(result).toBe('        - deep')
    })

    it('preserves existing "- " bullets unchanged', () => {
      const result = convertMarkdownToXmindmark('    - already')
      expect(result).toBe('    - already')
    })

    it('passes through plain text lines untouched', () => {
      const result = convertMarkdownToXmindmark('plain prose line')
      expect(result).toBe('plain prose line')
    })
  })

  describe('idempotence', () => {
    it('running the converter twice on a representative sample is the same as once', () => {
      const md = [
        '# Title',
        '',
        '**Key:** value',
        '',
        '## Section',
        '### Sub',
        '* bullet',
        '    * deeper',
      ].join('\n')
      const once = convertMarkdownToXmindmark(md)
      const twice = convertMarkdownToXmindmark(once)
      expect(twice).toBe(once)
    })
  })
})
