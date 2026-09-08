// Unit tests for skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs
// Each test exercises one rule from the design spec
// (docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md).
import { describe, it, expect } from 'vitest'
import { convertMarkdownToXmindmark } from '../../lib/xmind/xmindmarkConverter.mjs'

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
    it('drops a standalone separator line between bullets', () => {
      const result = convertMarkdownToXmindmark('- a\n---\n- b')
      expect(result).toBe('- a\n- b')
    })

    it('drops a separator surrounded by blank lines between bullets', () => {
      const result = convertMarkdownToXmindmark('- a\n\n---\n\n- b')
      expect(result).toBe('- a\n\n\n- b')
    })
  })

  describe('rule 5 — markdown table rows are dropped', () => {
    it('drops data rows between bullets', () => {
      const result = convertMarkdownToXmindmark('- before\n| col1 | col2 |\n- after')
      expect(result).toBe('- before\n- after')
    })

    it('drops alignment rows', () => {
      const result = convertMarkdownToXmindmark('|---|---|\n')
      expect(result).toBe('')
    })

    it('preserves fixture table cells under Test Dashboards and Test Saved Views as nested topic chains', () => {
      const md = [
        '### Test Dashboards',
        '',
        '| Name | Shape | Purpose |',
        '| --- | --- | --- |',
        '| `DSH_BasicGrid` | 1 page | RemoveControl tests |',
        '',
        '### Test Saved Views',
        '',
        '| Name | Source dashboard | Captured manipulations |',
        '| --- | --- | --- |',
        '| `SV_NoOp_Baseline` | `DSH_BasicGrid` | none |',
      ].join('\n')

      const result = convertMarkdownToXmindmark(md)

      expect(result).toBe([
        '    - Test Dashboards',
        '',
        '        - `DSH_BasicGrid`',
        '            - 1 page',
        '                - RemoveControl tests',
        '',
        '    - Test Saved Views',
        '',
        '        - `SV_NoOp_Baseline`',
        '            - `DSH_BasicGrid`',
        '                - none',
      ].join('\n'))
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
  })

  describe('rule 9 — numbered list items become "- " bullets at the same indent', () => {
    it('rewrites a top-level numbered item that follows a central topic', () => {
      const result = convertMarkdownToXmindmark('# Title\n1. first item')
      expect(result).toBe('Title\n- first item')
    })

    it('rewrites a multi-digit numbered item', () => {
      const result = convertMarkdownToXmindmark('# Title\n10. tenth item')
      expect(result).toBe('Title\n- tenth item')
    })

    it('rewrites an indented numbered item and preserves the indent', () => {
      const result = convertMarkdownToXmindmark('# Title\n    2. nested item')
      expect(result).toBe('Title\n    - nested item')
    })

    it('does not rewrite a digit followed by a non-dot character (drops as orphan after central)', () => {
      const result = convertMarkdownToXmindmark('# Title\n100 search boxes are displayed\n- bullet')
      expect(result).toBe('Title\n- bullet')
    })

    it('does not rewrite a digit-dot without a trailing space (drops as orphan)', () => {
      const result = convertMarkdownToXmindmark('# Title\n1.5x speed\n- bullet')
      expect(result).toBe('Title\n- bullet')
    })
  })

  describe('rule 10 — orphan free-text paragraph lines are dropped after the central topic', () => {
    it('drops a free-text paragraph between the central topic and the first bullet', () => {
      const md = '# Title\n\nA preamble paragraph with details.\n\n- root bullet'
      const result = convertMarkdownToXmindmark(md)
      // Central + blank + (orphan dropped) + blank + bullet
      expect(result).toBe('Title\n\n\n- root bullet')
    })

    it('drops a section intro paragraph that sits between an H2 and a bullet', () => {
      const md = '## Section\n\nIntro text describing the section.\n\n- item'
      const result = convertMarkdownToXmindmark(md)
      // H2 emits blank + "- Section"; then blank, dropped orphan, blank, nested bullet
      expect(result).toBe('\n- Section\n\n\n    - item')
    })

    it('keeps blank lines (xmindmark ignores them between same-level topics)', () => {
      const result = convertMarkdownToXmindmark('- one\n\n- two')
      expect(result).toBe('- one\n\n- two')
    })

    it('drops free text but keeps the central topic intact', () => {
      const md = '# Central\n\nOrphan text.\n- bullet'
      const result = convertMarkdownToXmindmark(md)
      // Central + blank + (orphan dropped) + bullet
      expect(result).toBe('Central\n\n- bullet')
    })

    it('drops a numbered list intro paragraph and auto-promotes the numbered items to children of the section', () => {
      const md = '## Exclusions\n\nThe following are out of scope:\n\n1. Item one\n2. Item two'
      const result = convertMarkdownToXmindmark(md)
      // "## Exclusions" sets lastTopicIndent=0; numbered items render at indent 4 as children.
      expect(result).toBe('\n- Exclusions\n\n\n    - Item one\n    - Item two')
    })

    it('numbered items after the central topic with no section land at indent 0', () => {
      const md = '# Title\n1. Item one\n2. Item two'
      const result = convertMarkdownToXmindmark(md)
      // Central topic sets lastTopicIndent=-4; max(0, 0)=0 → root-level bullets.
      expect(result).toBe('Title\n- Item one\n- Item two')
    })

    it('numbered items become children of the most recent root bullet', () => {
      const md = '- Parent\n1. Child A\n2. Child B'
      const result = convertMarkdownToXmindmark(md)
      // "- Parent" sets lastTopicIndent=0; children render at indent 4.
      expect(result).toBe('- Parent\n    - Child A\n    - Child B')
    })

    it('preserves explicit deeper indent on numbered items', () => {
      const md = '## Section\n        1. Deep item'
      const result = convertMarkdownToXmindmark(md)
      // Source indent 8 is deeper than lastTopicIndent+4=4; preserve source indent.
      expect(result).toBe('\n- Section\n        - Deep item')
    })
  })

  describe('rule 11 — first non-blank line is the implicit central topic when no rule matched', () => {
    it('keeps a plain-text first line as the central topic', () => {
      const result = convertMarkdownToXmindmark('Already-converted Title\n- bullet')
      expect(result).toBe('Already-converted Title\n- bullet')
    })

    it('keeps a plain-text first line even when followed by orphan free text', () => {
      const result = convertMarkdownToXmindmark('Already Central\nOrphan after central\n- bullet')
      // First non-blank is central (preserved); subsequent orphan dropped; bullet kept.
      expect(result).toBe('Already Central\n- bullet')
    })
  })

  describe('headingNest — unindented bullets nest under H2/H3', () => {
    it('nests an unindented dash bullet under an H2', () => {
      const md = '## Pre-Requisites\n- report-no-description — purpose'
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe('\n- Pre-Requisites\n    - report-no-description — purpose')
    })

    it('nests unindented H3 steps under Common Setup', () => {
      const md = [
        '## Common Setup',
        '### CS-1 Eligible Library editor',
        '- Sign in as editor-eligible.',
        '- Keep Authoring closed.',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1 Eligible Library editor',
        '        - Sign in as editor-eligible.',
        '        - Keep Authoring closed.',
      ].join('\n'))
    })

    it('nests an already-indented H3 first bullet as a child, not a skip-level grandchild', () => {
      const md = [
        '## Common Setup',
        '### CS-1',
        '    - Sign in as editor-eligible.',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1',
        '        - Sign in as editor-eligible.',
      ].join('\n'))
    })

    it('keeps relative indent after an unindented H3 first bullet (mixed BCED dialect)', () => {
      const md = [
        '## Common Setup',
        '### CS-1 Eligible Library editor',
        '- Sign in as editor-eligible.',
        '    - Keep Authoring closed.',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1 Eligible Library editor',
        '        - Sign in as editor-eligible.',
        '            - Keep Authoring closed.',
      ].join('\n'))
    })

    it('keeps relative indent after an already-indented H3 first bullet (trial-2 nested)', () => {
      const md = [
        '## Common Setup',
        '### CS-1',
        '    - Sign in as USR_ReportAuthor26.',
        '        - Open RPT_ObjectBrowserMixed26.',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1',
        '        - Sign in as USR_ReportAuthor26.',
        '            - Open RPT_ObjectBrowserMixed26.',
      ].join('\n'))
    })

    it('keeps a canonical top-layer bullet at root after Common Setup', () => {
      const md = [
        '## Common Setup',
        '### CS-1 Eligible Library editor',
        '- Sign in as editor-eligible.',
        '- EndToEnd',
        '    - Library Home item-info',
        '        * <P0> Save a description',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1 Eligible Library editor',
        '        - Sign in as editor-eligible.',
        '- EndToEnd',
        '    - Library Home item-info',
        '        - <P0> Save a description',
      ].join('\n'))
    })

    it('omits Iterates: topics and keeps Applies to: under a scenario', () => {
      const md = [
        '# Feature QA Plan',
        '- EndToEnd',
        '    - Happy path',
        '        * <P0> [happy-path] Edit with current selections keeps prompt answers',
        '            - Applies to: Library-Report/consumption; Library-Report/authoring',
        '            - Iterates: qualification-kind = attribute qualification; set qualification',
        '            - For each declared qualification kind, edit the report',
        '                - The prompt answers stay',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toContain('Applies to:')
      expect(result).not.toContain('Iterates:')
      expect(result).toContain('For each declared qualification kind, edit the report')
      expect(result).toContain('The prompt answers stay')
    })

    it('leaves a Coverage Draft top-layer tree at root so the empty H2 is omitted', () => {
      const md = [
        '## Coverage Draft',
        '- EndToEnd',
        '    - Library Home item-info',
        '        * <P0> Save a description',
        '            - From CS-2, save',
        '                - The description appears',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '- EndToEnd',
        '    - Library Home item-info',
        '        - <P0> Save a description',
        '            - From CS-2, save',
        '                - The description appears',
      ].join('\n'))
    })

    it('does not omit a childless H3 that has a later sibling H3', () => {
      const md = [
        '## Common Setup',
        '### CS-1 Eligible Library editor',
        '### CS-2 Library Home item-info',
        '- Start from CS-1.',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        '',
        '- Common Setup',
        '    - CS-1 Eligible Library editor',
        '    - CS-2 Library Home item-info',
        '        - Start from CS-1.',
      ].join('\n'))
    })

    it('omits table-only H2 roots and keeps a following H2 that has children', () => {
      const md = [
        '# Title',
        '## Coverage Lens Dispositions',
        '| a | b |',
        '| --- | --- |',
        '| 1 | 2 |',
        '## Source Traceability Audit',
        '| c | d |',
        '## Coverage Draft',
        '- EndToEnd',
        '    - child',
      ].join('\n')
      const result = convertMarkdownToXmindmark(md)
      expect(result).toBe([
        'Title',
        '- EndToEnd',
        '    - child',
      ].join('\n'))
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
