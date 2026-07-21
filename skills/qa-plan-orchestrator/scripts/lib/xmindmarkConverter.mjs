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

/**
 * @param {string} markdown
 * @returns {string}
 */
export function convertMarkdownToXmindmark(markdown) {
  // Mimic Python's str.splitlines() for common Markdown inputs by splitting on
  // CRLF, LF, or bare CR line endings without leaving trailing '\r' characters.
  // String.prototype.split with this regex still produces a trailing empty element
  // when the input ends with a newline, so strip it to preserve the
  // no-trailing-empty-line behavior.
  const raw = markdown.split(/\r\n|\r|\n/)
  const lines = raw[raw.length - 1] === '' ? raw.slice(0, -1) : raw
  const out = []
  // Indent of the most recently emitted topic. Sentinel -4 means "central
  // topic level" so a numbered-list child computed as lastTopicIndent + 4
  // lands at indent 0 (root) when no other parent is present.
  let state = { centralEmitted: false, preservedTableSection: false, preservedTableHeaders: null, lastTopicIndent: -4 }

  for (const line of lines) {
    const stripped = line.trim()

    // Rules 1-3: headings
    const heading = tryHeadingRule(line, state)
    if (heading) { out.push(...heading.emit); state = heading.state; continue }

    // Rule 4: bare "---" separator → drop
    if (stripped === '---') {
      continue
    }

    // Rule 5: Markdown table rows
    const tableRow = tryTableRowRule(line, stripped, state)
    if (tableRow) { out.push(...tableRow.emit); state = tableRow.state; continue }

    // Rules 6-8: bold-meta / star bullet / dash bullet
    const bullet = tryBulletRule(line, stripped, state)
    if (bullet) { out.push(...bullet.emit); state = bullet.state; continue }

    // Rule 9: numbered list item
    const numbered = tryNumberedListRule(line, state)
    if (numbered) { out.push(...numbered.emit); state = numbered.state; continue }

    // Rule 10: blank line → preserve. Blank lines are ignored by the parser
    // between same-level topics but help readability of the source.
    if (stripped === '') {
      out.push(line)
      state = { ...state, preservedTableHeaders: null }
      continue
    }

    // Rule 11: first non-blank line that did not match any rule above is the
    // implicit central topic (supports idempotent round-tripping of an
    // already-converted file where "# " has been stripped).
    if (!state.centralEmitted) {
      out.push(line)
      state = { ...state, centralEmitted: true, lastTopicIndent: -4 }
      continue
    }

    // Default: drop orphan free-text. Free-text paragraphs after the central
    // topic are not valid XMindMark content and would prevent the file from
    // converting on https://markxmind.js.org/.
  }

  return out.join('\n')
}
