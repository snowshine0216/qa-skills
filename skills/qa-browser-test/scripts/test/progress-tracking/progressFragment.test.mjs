// Pure grammar tests for progressFragment.mjs — the strict `<!-- unit: id -->`
// fragment format that shard files (test_progress/shards/<family>-NN.md) are
// composed of. See plan-shared-context.md: "Assembly extracts blocks by
// `<!-- unit: id -->` and emits them by unit_order; it never concatenates
// whole shard files." — extractUnitBlocks/validateUnitBlock are the parsing
// half of that contract.

import { describe, it, expect } from 'vitest'
import { extractUnitBlocks, validateUnitBlock } from '../../lib/progress-tracking/progressFragment.mjs'

// Captures a thrown error without a try/catch at every call site, so tests can
// assert on `.code` (this repo's stable error-identity convention — see
// progressRepository.test.mjs's `.catch((err) => err.code)` sibling pattern,
// adapted for a synchronous/pure call).
function throwsWith(fn) {
  try {
    fn()
    return null
  } catch (err) {
    return err
  }
}

function unitBlock(id, { header = id, extraBody = '' } = {}) {
  return `<!-- unit: ${id} -->
### ${header} — Some Title (Library/view)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** library_fixture
${extraBody}
**Setup:**
1. [ ] Navigate and prepare.

**Checks:**
- [ ] \`chk-1\` value = Q1
`
}

describe('extractUnitBlocks — splitting a shard file into unit fragments', () => {
  it('splits two concatenated well-formed blocks by their `<!-- unit: id -->` anchors', () => {
    const text = `${unitBlock('scenario-01--Library-Dashboard--view')}\n${unitBlock('scenario-02--Library-Dashboard--view')}`
    const blocks = extractUnitBlocks(text)
    expect(blocks.map((b) => b.id)).toEqual([
      'scenario-01--Library-Dashboard--view',
      'scenario-02--Library-Dashboard--view',
    ])
  })

  it('each returned block text begins with its own anchor comment', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view')
    const [block] = extractUnitBlocks(text)
    expect(block.text.startsWith('<!-- unit: scenario-01--Library-Dashboard--view -->\n')).toBe(true)
  })

  it('rejects a block whose header id does not match its anchor id', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { header: 'scenario-99--Library-Dashboard--view' })
    const err = throwsWith(() => extractUnitBlocks(text))
    expect(err).not.toBeNull()
    expect(err.code).toBe('PROGRESS_FRAGMENT_HEADER_MISMATCH')
  })

  it('rejects H1 content inside a block (planner-forbidden global heading)', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody: '\n# A forbidden top-level heading\n' })
    const err = throwsWith(() => extractUnitBlocks(text))
    expect(err.code).toBe('PROGRESS_FRAGMENT_FORBIDDEN_HEADING')
  })

  it('rejects H2 content inside a block (planner-forbidden global heading)', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody: '\n## A forbidden second-level heading\n' })
    const err = throwsWith(() => extractUnitBlocks(text))
    expect(err.code).toBe('PROGRESS_FRAGMENT_FORBIDDEN_HEADING')
  })

  it('does NOT reject the block own H3 unit header (### id — title)', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view')
    expect(() => extractUnitBlocks(text)).not.toThrow()
  })

  it('a fenced code block containing heading-like lines does not split the block or trip the H1/H2 rule', () => {
    const extraBody = `
\`\`\`text
# looks like a heading but is inside a fence
<!-- unit: scenario-99--Library-Dashboard--view -->
### scenario-99--Library-Dashboard--view — fake
\`\`\`
`
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody })
    const blocks = extractUnitBlocks(text)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].id).toBe('scenario-01--Library-Dashboard--view')
    expect(blocks[0].text).toContain('looks like a heading but is inside a fence')
  })

  it('a fenced code block containing an anchor-like line does not create a second unit anchor', () => {
    const extraBody = `
\`\`\`text
<!-- unit: scenario-01--Library-Dashboard--view -->
\`\`\`
`
    const text = `${unitBlock('scenario-01--Library-Dashboard--view', { extraBody })}\n${unitBlock('scenario-02--Library-Dashboard--view')}`
    const blocks = extractUnitBlocks(text)
    expect(blocks.map((b) => b.id)).toEqual([
      'scenario-01--Library-Dashboard--view',
      'scenario-02--Library-Dashboard--view',
    ])
  })

  it('rejects duplicate anchors sharing the same unit id', () => {
    const text = `${unitBlock('scenario-01--Library-Dashboard--view')}\n${unitBlock('scenario-01--Library-Dashboard--view')}`
    const err = throwsWith(() => extractUnitBlocks(text))
    expect(err.code).toBe('PROGRESS_FRAGMENT_DUPLICATE_ANCHOR')
  })

  it('normalizes CRLF line endings to LF', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view').replace(/\n/g, '\r\n')
    const [block] = extractUnitBlocks(text)
    expect(block.text).not.toContain('\r')
    expect(block.text.startsWith('<!-- unit: scenario-01--Library-Dashboard--view -->\n')).toBe(true)
  })

  it('every returned fragment ends with exactly one trailing LF, even with extra trailing blank lines in the source', () => {
    const text = `${unitBlock('scenario-01--Library-Dashboard--view')}\n\n\n`
    const [block] = extractUnitBlocks(text)
    expect(block.text.endsWith('\n')).toBe(true)
    expect(block.text.endsWith('\n\n')).toBe(false)
  })

  it('returns an empty array for text with no unit anchors', () => {
    expect(extractUnitBlocks('# Just a header\n\nSome prose.\n')).toEqual([])
  })

  it('does not mutate its input string (pure)', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view')
    const snapshot = text
    extractUnitBlocks(text)
    expect(text).toBe(snapshot)
  })
})

describe('validateUnitBlock — single-fragment grammar check', () => {
  it('accepts a well-formed block matching its expected unit id', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view')
    expect(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view')).not.toThrow()
  })

  it('rejects a block whose anchor id does not equal expectedUnit', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view')
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-02--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_ANCHOR_MISMATCH')
  })

  it('rejects text that does not begin with an anchor comment at all', () => {
    const err = throwsWith(() => validateUnitBlock('### scenario-01 — no anchor\nbody\n', 'scenario-01'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_ANCHOR_MISMATCH')
  })

  it('rejects a header id mismatch', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { header: 'scenario-02--Library-Dashboard--view' })
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_HEADER_MISMATCH')
  })

  it('rejects a forbidden H1 heading inside the block body', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody: '\n# nope\n' })
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_FORBIDDEN_HEADING')
  })

  it('rejects a forbidden H2 heading inside the block body', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody: '\n## nope\n' })
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_FORBIDDEN_HEADING')
  })

  it('rejects text with no trailing LF', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view').slice(0, -1)
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_TRAILING_LF')
  })

  it('rejects text with more than one trailing LF', () => {
    const text = `${unitBlock('scenario-01--Library-Dashboard--view')}\n`
    const err = throwsWith(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view'))
    expect(err.code).toBe('PROGRESS_FRAGMENT_TRAILING_LF')
  })

  it('accepts a CRLF-normalized block (does not require the caller to pre-normalize)', () => {
    const text = unitBlock('scenario-01--Library-Dashboard--view').replace(/\n/g, '\r\n')
    expect(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view')).not.toThrow()
  })

  it('is unaffected by heading-like lines inside a fenced code block', () => {
    const extraBody = `
\`\`\`text
# not a real heading
## also not real
\`\`\`
`
    const text = unitBlock('scenario-01--Library-Dashboard--view', { extraBody })
    expect(() => validateUnitBlock(text, 'scenario-01--Library-Dashboard--view')).not.toThrow()
  })

  it('every thrown error carries the expectedUnit id as context', () => {
    const err = throwsWith(() => validateUnitBlock('bogus', 'scenario-01--Library-Dashboard--view'))
    expect(err.unitId).toBe('scenario-01--Library-Dashboard--view')
  })
})
