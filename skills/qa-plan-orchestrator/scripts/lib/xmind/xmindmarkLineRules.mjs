/**
 * Per-line XMindMark conversion rules, extracted out of
 * xmindmarkConverter.mjs (module decomposition batch 1b). Each `tryXRule`
 * function mirrors one numbered rule from the original convertMarkdownToXmindmark
 * loop: given the raw line (and, where the rule needs it, the trimmed
 * `stripped` form and the loop's running `state`), it returns `null` when
 * the rule does not match this line, or `{ emit, state }` — the lines to
 * push to the output and the FULL next state (state is always returned in
 * full, spread from the input state, never partial) — when it does.
 *
 * `state` shape: `{ centralEmitted, preservedTableSection,
 * preservedTableHeaders, lastTopicIndent, headingNest, headingListShift }`.
 * Pure — no I/O, no mutation of the passed-in state object.
 */

import { ALLOWED_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'

const TOP_LAYER_TITLES = new Set(ALLOWED_TOP_LAYERS)
const BOLD_META_RE = /^\*\*([^*]+):\*\*\s*(.*)$/
const URL_RE = /(https?:\/\/\S+)/g
const LEADING_STAR_RE = /^(\s*)\* /
const LEADING_DASH_RE = /^(\s*)- /
const NUMBERED_LIST_RE = /^(\s*)\d+\. (.*)$/
const LEADING_WS_RE = /^(\s*)/
const TABLE_SEPARATOR_RE = /^:?-{3,}:?$/
const PRESERVED_TABLE_SECTIONS = new Set(['test dashboards', 'test saved views'])

const indentOf = (line) => {
  const m = line.match(LEADING_WS_RE)
  return m ? m[1].length : 0
}

const tableCellsOf = (line) => line
  .trim()
  .replace(/^\|/, '')
  .replace(/\|$/, '')
  .split('|')
  .map((cell) => cell.trim())

const isTableSeparator = (cells) => cells.length > 0 && cells.every((cell) => TABLE_SEPARATOR_RE.test(cell))

const formatTableCell = (cell) => cell.trim().replace(URL_RE, '[L:$1]')

const formatPreservedTableRow = (cells) => cells
  .map((cell, index) => {
    const value = formatTableCell(cell)
    if (!value && index > 0) return ''
    return `${' '.repeat(8 + (index * 4))}- ${value || 'Row'}`
  })
  .filter(Boolean)

function headingFollowState(state, headingNest, lastTopicIndent, extras = {}) {
  return {
    ...state,
    centralEmitted: true,
    preservedTableSection: false,
    preservedTableHeaders: null,
    lastTopicIndent,
    headingNest,
    headingListShift: null,
    ...extras,
  }
}

function nestBulletLine(line, headingListShift) {
  return `${' '.repeat(headingListShift ?? 0)}${line}`
}

function bulletFollowState(state, line) {
  return { ...state, centralEmitted: true, lastTopicIndent: indentOf(line) }
}

function isRootTopLayerBullet(line) {
  const match = line.match(/^(\s*)- (.*)$/)
  if (!match || match[1].length !== 0) return false
  return TOP_LAYER_TITLES.has(match[2].trim())
}

function headingListShiftFor(state, sourceIndent) {
  if (state.headingListShift == null) {
    return state.headingNest > 0 ? state.headingNest - sourceIndent : 0
  }
  return state.headingListShift
}

function isIteratesBullet(line, stripped) {
  if (!LEADING_STAR_RE.test(line) && !LEADING_DASH_RE.test(line)) return false
  return stripped.replace(/^[-*]\s+/, '').startsWith('Iterates:')
}

function emitNestedBullet(line, state) {
  if (isRootTopLayerBullet(line)) {
    return {
      emit: [line],
      state: { ...state, centralEmitted: true, lastTopicIndent: 0, headingNest: 0, headingListShift: 0 },
    }
  }
  const headingListShift = headingListShiftFor(state, indentOf(line))
  const nested = nestBulletLine(line, headingListShift)
  return { emit: [nested], state: { ...bulletFollowState(state, nested), headingListShift } }
}

// Rules 1-3: H1 -> central topic, H2 -> blank line + root-level topic,
// H3 -> 4-space-indented subtopic (and flags a preserved-table section).
export function tryHeadingRule(line, state) {
  if (line.startsWith('# ')) {
    return { emit: [line.slice(2)], state: headingFollowState(state, 0, -4) }
  }
  if (line.startsWith('## ')) {
    return { emit: ['', '- ' + line.slice(3).trim()], state: headingFollowState(state, 4, 0) }
  }
  if (line.startsWith('### ')) {
    const heading = line.slice(4).trim()
    const preservedTableSection = PRESERVED_TABLE_SECTIONS.has(heading.toLowerCase())
    return { emit: ['    - ' + heading], state: headingFollowState(state, 8, 4, { preservedTableSection }) }
  }
  return null
}

// Rule 5: Markdown table rows -> drop, except fixture inventory tables that
// need to remain readable in the generated mind map.
export function tryTableRowRule(line, stripped, state) {
  if (!stripped.startsWith('|')) return null
  if (!state.preservedTableSection) return { emit: [], state }

  const cells = tableCellsOf(line)
  if (isTableSeparator(cells)) return { emit: [], state }
  if (!state.preservedTableHeaders) return { emit: [], state: { ...state, preservedTableHeaders: cells } }

  const tableTopics = formatPreservedTableRow(cells)
  return { emit: tableTopics, state: { ...state, centralEmitted: true, lastTopicIndent: 8 + ((tableTopics.length - 1) * 4) } }
}

// Rules 6-8: top-level "**Key:** value" -> "- Key: value" (no headingNest);
// leading "* " -> "- "; dash/star bullets emit at sourceIndent + headingListShift.
export function tryBulletRule(line, stripped, state) {
  const boldMeta = stripped.match(BOLD_META_RE)
  if (boldMeta && !line.startsWith(' ') && !line.startsWith('\t')) {
    const key = boldMeta[1].trim()
    const val = boldMeta[2].trim().replace(URL_RE, '[L:$1]')
    const node = `- ${key}: ${val}`.replace(/[: ]+$/, '')
    return { emit: [node], state: { ...state, centralEmitted: true, lastTopicIndent: 0 } }
  }

  if (isIteratesBullet(line, stripped)) return { emit: [], state }

  if (LEADING_STAR_RE.test(line)) {
    return emitNestedBullet(line.replace(LEADING_STAR_RE, '$1- '), state)
  }

  if (LEADING_DASH_RE.test(line)) return emitNestedBullet(line, state)

  return null
}

// Rule 9: numbered list item ("1. text") -> "- text" auto-promoted to a
// child of the most recent topic. lastTopicIndent is deliberately NOT
// updated — successive items remain siblings of one another.
export function tryNumberedListRule(line, state) {
  const numMatch = line.match(NUMBERED_LIST_RE)
  if (!numMatch) return null
  const sourceIndent = numMatch[1].length
  const targetIndent = Math.max(sourceIndent, state.lastTopicIndent + 4)
  return { emit: [' '.repeat(targetIndent) + '- ' + numMatch[2]], state: { ...state, centralEmitted: true } }
}
