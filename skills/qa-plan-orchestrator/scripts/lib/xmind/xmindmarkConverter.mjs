/**
 * Pure converter: standard Markdown qa_plan_final.md → XMindMark text.
 *
 * Rules are tried in order; the first match wins. The output must be valid
 * XMindMark per the markxmind spec at https://github.com/jinzcdev/markxmind:
 * the first non-blank line is the central topic, every other content line
 * must be a bullet (- or *) at some indent level. Free-text paragraphs and
 * unrecognized line shapes after the central topic are dropped so the
 * resulting file parses cleanly on https://markxmind.js.org/.
 *
 * See docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md
 * for the original Python rule table; rules 8-11 were added later to drop
 * free-text orphan lines, fold numbered lists into bullets (auto-promoted
 * as children of the most recent topic), and recognize an implicit central
 * topic for already-converted input.
 */

import { tryHeadingRule, tryTableRowRule, tryBulletRule, tryNumberedListRule } from './xmindmarkLineRules.mjs'
import { omitEmptyH2OriginRoots } from './xmindmarkEmptyH2.mjs'

/**
 * @param {string} markdown
 * @returns {string}
 */
export function convertMarkdownToXmindmark(markdown) {
  // Mimic Python's str.splitlines(): split on CRLF/LF/bare-CR without
  // leaving trailing '\r', and drop the trailing empty element a
  // terminal newline would otherwise produce.
  const raw = markdown.split(/\r\n|\r|\n/)
  const sourceLines = raw[raw.length - 1] === '' ? raw.slice(0, -1) : raw
  const { lines, h2OriginIndexes } = convertSourceLines(sourceLines)
  return omitEmptyH2OriginRoots(lines, h2OriginIndexes).join('\n')
}

function convertSourceLines(sourceLines) {
  const out = []
  const h2OriginIndexes = []
  let state = {
    centralEmitted: false,
    preservedTableSection: false,
    preservedTableHeaders: null,
    lastTopicIndent: -4, // sentinel: numbered child at lastTopicIndent+4 lands at 0
    headingNest: 0,
    headingListShift: null,
  }

  for (const line of sourceLines) {
    const stripped = line.trim()
    const heading = tryHeadingRule(line, state)
    if (heading) {
      out.push(...heading.emit)
      if (line.startsWith('## ')) h2OriginIndexes.push(out.length - 1)
      state = heading.state
      continue
    }

    if (stripped === '---') continue

    const tableRow = tryTableRowRule(line, stripped, state)
    if (tableRow) { out.push(...tableRow.emit); state = tableRow.state; continue }

    const bullet = tryBulletRule(line, stripped, state)
    if (bullet) { out.push(...bullet.emit); state = bullet.state; continue }

    const numbered = tryNumberedListRule(line, state)
    if (numbered) { out.push(...numbered.emit); state = numbered.state; continue }

    if (stripped === '') {
      out.push(line)
      state = { ...state, preservedTableHeaders: null }
      continue
    }

    if (!state.centralEmitted) {
      out.push(line)
      state = { ...state, centralEmitted: true, lastTopicIndent: -4 }
      continue
    }
  }

  return { lines: out, h2OriginIndexes }
}
