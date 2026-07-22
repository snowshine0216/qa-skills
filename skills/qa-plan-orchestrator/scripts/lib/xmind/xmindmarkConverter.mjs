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
  // Mimic Python's str.splitlines(): split on CRLF/LF/bare-CR without
  // leaving trailing '\r', and drop the trailing empty element a
  // terminal newline would otherwise produce.
  const raw = markdown.split(/\r\n|\r|\n/)
  const lines = raw[raw.length - 1] === '' ? raw.slice(0, -1) : raw
  const out = []
  // lastTopicIndent sentinel -4 = central-topic level, so a numbered-list
  // child computed as lastTopicIndent + 4 lands at indent 0 when no other
  // parent topic is present.
  let state = { centralEmitted: false, preservedTableSection: false, preservedTableHeaders: null, lastTopicIndent: -4 }

  for (const line of lines) {
    const stripped = line.trim()

    // Rules 1-3: headings (see xmindmarkLineRules.mjs for each rule's detail)
    const heading = tryHeadingRule(line, state)
    if (heading) { out.push(...heading.emit); state = heading.state; continue }

    if (stripped === '---') continue // Rule 4: bare separator → drop

    const tableRow = tryTableRowRule(line, stripped, state) // Rule 5
    if (tableRow) { out.push(...tableRow.emit); state = tableRow.state; continue }

    const bullet = tryBulletRule(line, stripped, state) // Rules 6-8
    if (bullet) { out.push(...bullet.emit); state = bullet.state; continue }

    const numbered = tryNumberedListRule(line, state) // Rule 9
    if (numbered) { out.push(...numbered.emit); state = numbered.state; continue }

    // Rule 10: blank line → preserve as-is
    if (stripped === '') {
      out.push(line)
      state = { ...state, preservedTableHeaders: null }
      continue
    }

    // Rule 11: first unmatched non-blank line is the implicit central topic
    if (!state.centralEmitted) {
      out.push(line)
      state = { ...state, centralEmitted: true, lastTopicIndent: -4 }
      continue
    }
    // Default: drop orphan free-text — not valid XMindMark content.
  }

  return out.join('\n')
}
