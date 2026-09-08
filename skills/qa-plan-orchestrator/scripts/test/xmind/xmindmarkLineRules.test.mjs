// Characterization test for the per-line XMindMark conversion rules
// extracted out of xmindmarkConverter.mjs (module decomposition batch 1b).
// Pins each rule function's behavior through its own new leaf-module export
// surface; convertMarkdownToXmindmark's end-to-end behavior stays pinned by
// the existing golden-file test (xmindmarkConverter.golden.test.mjs) and
// unit tests (xmindmarkConverter.test.mjs), both unchanged.
import { describe, it, expect } from 'vitest'
import { tryHeadingRule, tryTableRowRule, tryBulletRule, tryNumberedListRule } from '../../lib/xmind/xmindmarkLineRules.mjs'

const BASE_STATE = {
  centralEmitted: false,
  preservedTableSection: false,
  preservedTableHeaders: null,
  lastTopicIndent: -4,
  headingNest: 0,
  headingListShift: null,
}

describe('tryHeadingRule', () => {
  it('converts an H1 into the central topic and resets state', () => {
    const result = tryHeadingRule('# Title', { ...BASE_STATE, centralEmitted: true, lastTopicIndent: 4, headingNest: 4 })
    expect(result.emit).toEqual(['Title'])
    expect(result.state.lastTopicIndent).toBe(-4)
    expect(result.state.headingNest).toBe(0)
    expect(result.state.headingListShift).toBeNull()
  })

  it('converts an H2 into a blank line + root-level topic', () => {
    const result = tryHeadingRule('## Section', BASE_STATE)
    expect(result.emit).toEqual(['', '- Section'])
    expect(result.state.lastTopicIndent).toBe(0)
    expect(result.state.headingNest).toBe(4)
    expect(result.state.headingListShift).toBeNull()
  })

  it('converts an H3 into a 4-space-indented subtopic and flags a preserved table section', () => {
    const result = tryHeadingRule('### Test Dashboards', BASE_STATE)
    expect(result.emit).toEqual(['    - Test Dashboards'])
    expect(result.state.preservedTableSection).toBe(true)
    expect(result.state.lastTopicIndent).toBe(4)
    expect(result.state.headingNest).toBe(8)
    expect(result.state.headingListShift).toBeNull()
  })

  it('returns null for a non-heading line', () => {
    expect(tryHeadingRule('plain text', BASE_STATE)).toBeNull()
  })
})

describe('tryTableRowRule', () => {
  it('drops a table row silently when not in a preserved table section', () => {
    const result = tryTableRowRule('| a | b |', '| a | b |', BASE_STATE)
    expect(result.emit).toEqual([])
    expect(result.state).toBe(BASE_STATE)
  })

  it('captures the header row without emitting when in a preserved section', () => {
    const state = { ...BASE_STATE, preservedTableSection: true }
    const result = tryTableRowRule('| Fixture | Shape |', '| Fixture | Shape |', state)
    expect(result.emit).toEqual([])
    expect(result.state.preservedTableHeaders).toEqual(['Fixture', 'Shape'])
  })

  it('emits topic lines for a data row once headers are captured', () => {
    const state = { ...BASE_STATE, preservedTableSection: true, preservedTableHeaders: ['Fixture', 'Shape'] }
    const result = tryTableRowRule('| DSH_Basic | grid |', '| DSH_Basic | grid |', state)
    expect(result.emit.length).toBeGreaterThan(0)
    expect(result.state.centralEmitted).toBe(true)
  })

  it('returns null for a non-table line', () => {
    expect(tryTableRowRule('plain text', 'plain text', BASE_STATE)).toBeNull()
  })
})

describe('tryBulletRule', () => {
  it('rewrites a top-level bold-meta line into a "- Key: value" node', () => {
    const result = tryBulletRule('**Feature:** Advanced Sort', '**Feature:** Advanced Sort', BASE_STATE)
    expect(result.emit).toEqual(['- Feature: Advanced Sort'])
    expect(result.state.centralEmitted).toBe(true)
  })

  it('rewrites a leading "* " bullet to "- " preserving indent', () => {
    const result = tryBulletRule('    * item', '* item', BASE_STATE)
    expect(result.emit).toEqual(['    - item'])
    expect(result.state.lastTopicIndent).toBe(4)
  })

  it('keeps a leading "- " bullet as-is', () => {
    const result = tryBulletRule('  - item', '- item', BASE_STATE)
    expect(result.emit).toEqual(['  - item'])
    expect(result.state.lastTopicIndent).toBe(2)
  })

  it('emits a dash bullet at sourceIndent + headingNest', () => {
    const result = tryBulletRule('- item', '- item', { ...BASE_STATE, headingNest: 4 })
    expect(result.emit).toEqual(['    - item'])
    expect(result.state.lastTopicIndent).toBe(4)
  })

  it('resets headingNest when the bullet is a canonical top-layer title', () => {
    const result = tryBulletRule('- EndToEnd', '- EndToEnd', { ...BASE_STATE, headingNest: 8 })
    expect(result.emit).toEqual(['- EndToEnd'])
    expect(result.state.headingNest).toBe(0)
    expect(result.state.headingListShift).toBe(0)
    expect(result.state.lastTopicIndent).toBe(0)
  })

  it('shifts the first indented bullet under headingNest to the heading, not past it', () => {
    const result = tryBulletRule('    - Sign in', '- Sign in', { ...BASE_STATE, headingNest: 8 })
    expect(result.emit).toEqual(['        - Sign in'])
    expect(result.state.headingListShift).toBe(4)
    expect(result.state.lastTopicIndent).toBe(8)
  })

  it('persists headingListShift for a later deeper bullet in the same section', () => {
    const first = tryBulletRule('    - Sign in', '- Sign in', { ...BASE_STATE, headingNest: 8 })
    const second = tryBulletRule('        - nested', '- nested', first.state)
    expect(second.emit).toEqual(['            - nested'])
    expect(second.state.headingListShift).toBe(4)
  })

  it('persists an indent-0 first-bullet shift for a later indent-4 child', () => {
    const first = tryBulletRule('- Sign in', '- Sign in', { ...BASE_STATE, headingNest: 8 })
    expect(first.emit).toEqual(['        - Sign in'])
    expect(first.state.headingListShift).toBe(8)
    const second = tryBulletRule('    - Keep closed', '- Keep closed', first.state)
    expect(second.emit).toEqual(['            - Keep closed'])
  })

  it('does not recompute a negative shift after top-layer headingListShift 0', () => {
    const top = tryBulletRule('- EndToEnd', '- EndToEnd', { ...BASE_STATE, headingNest: 8, headingListShift: 4 })
    const child = tryBulletRule('    - child', '- child', top.state)
    expect(child.emit).toEqual(['    - child'])
    expect(child.state.headingListShift).toBe(0)
  })

  it('clears a persisted headingListShift when a later heading is converted', () => {
    const first = tryBulletRule('- Sign in', '- Sign in', { ...BASE_STATE, headingNest: 8 })
    const heading = tryHeadingRule('### CS-2', first.state)
    expect(heading.state.headingListShift).toBeNull()
    expect(heading.state.headingNest).toBe(8)
  })

  it('returns null for a non-bullet line', () => {
    expect(tryBulletRule('plain text', 'plain text', BASE_STATE)).toBeNull()
  })

  it('drops an Iterates: bullet without changing state', () => {
    const incoming = { ...BASE_STATE, lastTopicIndent: 8, headingListShift: 0 }
    const result = tryBulletRule(
      '            - Iterates: save-outcome = save-over',
      '- Iterates: save-outcome = save-over',
      incoming,
    )
    expect(result.emit).toEqual([])
    expect(result.state).toBe(incoming)
  })

  it('drops a star Iterates: bullet without changing state', () => {
    const incoming = { ...BASE_STATE, lastTopicIndent: 8 }
    const result = tryBulletRule(
      '            * Iterates: qualification-kind = attribute qualification; set qualification',
      '* Iterates: qualification-kind = attribute qualification; set qualification',
      incoming,
    )
    expect(result.emit).toEqual([])
    expect(result.state).toBe(incoming)
  })

  it('keeps an Applies to: bullet', () => {
    const result = tryBulletRule(
      '            - Applies to: Library-Report/consumption',
      '- Applies to: Library-Report/consumption',
      BASE_STATE,
    )
    expect(result.emit).toEqual(['            - Applies to: Library-Report/consumption'])
  })
})

describe('tryNumberedListRule', () => {
  it('converts a numbered list item into a bullet at least one level deeper than the last topic', () => {
    const result = tryNumberedListRule('1. first', { ...BASE_STATE, lastTopicIndent: 0 })
    expect(result.emit).toEqual(['    - first'])
    expect(result.state.centralEmitted).toBe(true)
    // lastTopicIndent is deliberately unchanged — successive items stay siblings.
    expect(result.state.lastTopicIndent).toBe(0)
  })

  it('returns null for a non-numbered line', () => {
    expect(tryNumberedListRule('plain text', BASE_STATE)).toBeNull()
  })
})
