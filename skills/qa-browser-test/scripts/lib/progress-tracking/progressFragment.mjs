// Pure: the strict `<!-- unit: id -->` unit-fragment grammar that every
// test_progress/shards/<family>-NN.md shard is composed of. No fs/path
// imports, no I/O — this module only parses and validates markdown TEXT
// already in memory. See plan-shared-context.md: "Assembly extracts blocks
// by `<!-- unit: id -->` and emits them by unit_order; it never concatenates
// whole shard files" — extractUnitBlocks/validateUnitBlock are the parsing
// half that makes that possible.
//
// Grammar (planner + assembly both produce/consume text meeting this shape):
//   1. Each block begins with its own `<!-- unit: <id> -->` anchor line.
//   2. The next content line is an H3 unit header (`### <id> — ...`) whose
//      leading id token matches the anchor exactly.
//   3. No H1 (`# `) or H2 (`## `) heading may appear anywhere in the block
//      body — those are planner-forbidden global headings; H3+ is fine.
//   4. Fenced code blocks (``` or ~~~) are opaque: heading-like or
//      anchor-like lines inside them never split a block and never trip the
//      H1/H2 rule.
//   5. Anchors are unique — the same unit id may not anchor two blocks in the
//      same source text.
//   6. CRLF/CR line endings normalize to LF before any of the above is
//      evaluated.
//   7. A well-formed fragment ends with EXACTLY one trailing LF.

import { progressError } from './progressErrors.mjs'

// The anchor line's own id token has to survive `<!-- unit: X -->` exactly —
// no slashes/backticks; execution-unit ids are `source--surface--mode`
// joined with `--` (executionUnitId.mjs), so `-` is allowed but whitespace
// is not.
const ANCHOR_RE = /^<!--\s*unit:\s*(\S+)\s*-->$/
const HEADER_RE = /^###\s+(\S+)/
const FENCE_RE = /^(```|~~~)/
// Exactly one/two leading `#`s followed by whitespace — `###` (H3, the unit
// header itself) never matches either because the char right after the
// leading run is `#`, not whitespace.
const H1_RE = /^#(?!#)\s/
const H2_RE = /^##(?!#)\s/

export const PROGRESS_FRAGMENT_ANCHOR_MISMATCH = 'PROGRESS_FRAGMENT_ANCHOR_MISMATCH'
export const PROGRESS_FRAGMENT_HEADER_MISMATCH = 'PROGRESS_FRAGMENT_HEADER_MISMATCH'
export const PROGRESS_FRAGMENT_FORBIDDEN_HEADING = 'PROGRESS_FRAGMENT_FORBIDDEN_HEADING'
export const PROGRESS_FRAGMENT_DUPLICATE_ANCHOR = 'PROGRESS_FRAGMENT_DUPLICATE_ANCHOR'
export const PROGRESS_FRAGMENT_TRAILING_LF = 'PROGRESS_FRAGMENT_TRAILING_LF'

// Pure: CRLF/CR -> LF. Never mutates its argument (strings are immutable).
function normalizeLineEndings(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

// Pure: per-line "is this line inside a fenced code block" flags. Fence
// marker lines themselves are flagged `true` (opaque, like their contents) —
// only lines strictly between an opening and closing fence matter for the
// anchor-splitting / heading rules above.
function computeFenceFlags(lines) {
  let inFence = false
  return lines.map((line) => {
    if (FENCE_RE.test(line.trim())) {
      inFence = !inFence
      return true
    }
    return inFence
  })
}

// Pure: drop trailing blank lines, then join with exactly one trailing LF.
function trimToSingleTrailingLf(lines) {
  const copy = [...lines]
  while (copy.length > 0 && copy[copy.length - 1].trim() === '') copy.pop()
  return `${copy.join('\n')}\n`
}

function assertNoForbiddenHeadings(lines, expectedUnit) {
  const insideFence = computeFenceFlags(lines)
  lines.forEach((line, i) => {
    if (insideFence[i]) return
    const trimmed = line.trim()
    if (H1_RE.test(trimmed) || H2_RE.test(trimmed)) {
      throw progressError(
        PROGRESS_FRAGMENT_FORBIDDEN_HEADING,
        `unit block "${expectedUnit}" contains a forbidden H1/H2 heading: "${trimmed}"`,
        { unitId: expectedUnit, line: trimmed },
      )
    }
  })
}

/**
 * Pure: validate that `text` is a single well-formed unit fragment whose
 * anchor equals `expectedUnit`. Throws a stable-`code` error on any grammar
 * violation; returns `true` on success. Does not auto-fix anything (e.g. a
 * missing/duplicate trailing LF is rejected, not silently corrected) — that
 * normalization only happens in extractUnitBlocks, which is splitting raw
 * shard text rather than validating an already-isolated fragment.
 */
export function validateUnitBlock(text, expectedUnit) {
  const normalized = normalizeLineEndings(text)
  if (!normalized.endsWith('\n') || normalized.endsWith('\n\n')) {
    throw progressError(
      PROGRESS_FRAGMENT_TRAILING_LF,
      `unit block "${expectedUnit}" must end with exactly one LF`,
      { unitId: expectedUnit },
    )
  }

  const lines = normalized.slice(0, -1).split('\n')
  const anchorMatch = ANCHOR_RE.exec((lines[0] || '').trim())
  if (!anchorMatch || anchorMatch[1] !== expectedUnit) {
    throw progressError(
      PROGRESS_FRAGMENT_ANCHOR_MISMATCH,
      `unit block does not begin with the anchor "<!-- unit: ${expectedUnit} -->"`,
      { unitId: expectedUnit },
    )
  }

  const headerMatch = HEADER_RE.exec((lines[1] || '').trim())
  if (!headerMatch || headerMatch[1] !== expectedUnit) {
    throw progressError(
      PROGRESS_FRAGMENT_HEADER_MISMATCH,
      `unit block "${expectedUnit}" header id does not match its anchor`,
      { unitId: expectedUnit },
    )
  }

  assertNoForbiddenHeadings(lines, expectedUnit)
  return true
}

/** Pure: locate unit boundaries using only anchors outside fenced examples. */
export function findUnitBlockSpans(lines) {
  const insideFence = computeFenceFlags(lines)
  const anchors = lines.flatMap((line, start) => {
    if (insideFence[start]) return []
    const match = ANCHOR_RE.exec(line.trim())
    return match ? [{ id: match[1], start }] : []
  })
  const seen = new Set()
  for (const { id } of anchors) {
    if (seen.has(id)) throw progressError(PROGRESS_FRAGMENT_DUPLICATE_ANCHOR,
      `duplicate unit anchor "${id}" — the same unit id anchors more than one block`, { unitId: id })
    seen.add(id)
  }
  return anchors.map((anchor, index) => ({ ...anchor, end: anchors[index + 1]?.start ?? lines.length }))
}

/**
 * Pure: split `markdown` into well-formed unit fragments, one per top-level
 * `<!-- unit: id -->` anchor (anchors inside fenced code blocks never
 * split). Each returned block is independently normalized (CRLF -> LF,
 * trailing blank lines collapsed to exactly one LF) and then validated via
 * `validateUnitBlock`, so every returned block is grammar-valid by
 * construction. Throws `PROGRESS_FRAGMENT_DUPLICATE_ANCHOR` if the same unit
 * id anchors more than one block. Returns `[]` for text with no anchors.
 *
 * @returns {Array<{ id: string, text: string }>}
 */
export function extractUnitBlocks(markdown) {
  const lines = normalizeLineEndings(markdown).split('\n')
  return findUnitBlockSpans(lines).map(({ id, start, end }) => {
    const text = trimToSingleTrailingLf(lines.slice(start, end))
    validateUnitBlock(text, id)
    return { id, text }
  })
}
