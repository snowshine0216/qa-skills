// Characterization test for the per-line XMindMark conversion rules
// extracted out of xmindmarkConverter.mjs (module decomposition batch 1b).
// Pins each rule function's behavior through its own new leaf-module export
// surface; convertMarkdownToXmindmark's end-to-end behavior stays pinned by
// the existing golden-file test (xmindmarkConverter.golden.test.mjs) and
// unit tests (xmindmarkConverter.test.mjs), both unchanged.
import { describe, it, expect } from 'vitest'
import { tryHeadingRule, tryTableRowRule, tryBulletRule, tryNumberedListRule } from '../../lib/xmind/xmindmarkLineRules.mjs'

const BASE_STATE = { centralEmitted: false, preservedTableSection: false, preservedTableHeaders: null, lastTopicIndent: -4 }

describe('tryHeadingRule', () => {
  it('converts an H1 into the central topic and resets state', () => {
    const result = tryHeadingRule('# Title', { ...BASE_STATE, centralEmitted: true, lastTopicIndent: 4 })
    expect(result.emit).toEqual(['Title'])
    expect(result.state.lastTopicIndent).toBe(-4)
  })

  it('converts an H2 into a blank line + root-level topic', () => {
    const result = tryHeadingRule('## Section', BASE_STATE)
    expect(result.emit).toEqual(['', '- Section'])
    expect(result.state.lastTopicIndent).toBe(0)
  })

  it('converts an H3 into a 4-space-indented subtopic and flags a preserved table section', () => {
    const result = tryHeadingRule('### Test Dashboards', BASE_STATE)
    expect(result.emit).toEqual(['    - Test Dashboards'])
    expect(result.state.preservedTableSection).toBe(true)
    expect(result.state.lastTopicIndent).toBe(4)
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

  it('returns null for a non-bullet line', () => {
    expect(tryBulletRule('plain text', 'plain text', BASE_STATE)).toBeNull()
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
