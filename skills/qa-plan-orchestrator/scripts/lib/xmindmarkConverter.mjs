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

const BOLD_META_RE = /^\*\*([^*]+):\*\*\s*(.*)$/
const URL_RE = /(https?:\/\/\S+)/g
const LEADING_STAR_RE = /^(\s*)\* /
const LEADING_DASH_RE = /^(\s*)- /
const NUMBERED_LIST_RE = /^(\s*)\d+\. (.*)$/
const LEADING_WS_RE = /^(\s*)/
const TABLE_SEPARATOR_RE = /^:?-{3,}:?$/
const PRESERVED_TABLE_SECTIONS = new Set(['test dashboards', 'test personal views'])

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
  let centralEmitted = false
  let preservedTableSection = false
  let preservedTableHeaders = null
  // Indent of the most recently emitted topic. Sentinel -4 means "central
  // topic level" so a numbered-list child computed as lastTopicIndent + 4
  // lands at indent 0 (root) when no other parent is present.
  let lastTopicIndent = -4

  for (const line of lines) {
    const stripped = line.trim()

    // Rule 1: H1 → central topic (strip leading "# ")
    if (line.startsWith('# ')) {
      out.push(line.slice(2))
      centralEmitted = true
      preservedTableSection = false
      preservedTableHeaders = null
      lastTopicIndent = -4
      continue
    }

    // Rule 2: H2 → blank line + root-level topic
    if (line.startsWith('## ')) {
      out.push('')
      out.push('- ' + line.slice(3).trim())
      centralEmitted = true
      preservedTableSection = false
      preservedTableHeaders = null
      lastTopicIndent = 0
      continue
    }

    // Rule 3: H3 → 4-space-indented subtopic
    if (line.startsWith('### ')) {
      const heading = line.slice(4).trim()
      out.push('    - ' + heading)
      centralEmitted = true
      preservedTableSection = PRESERVED_TABLE_SECTIONS.has(heading.toLowerCase())
      preservedTableHeaders = null
      lastTopicIndent = 4
      continue
    }

    // Rule 4: bare "---" separator → drop
    if (stripped === '---') {
      continue
    }

    // Rule 5: Markdown table rows → drop, except fixture inventory tables that
    // need to remain readable in the generated mind map.
    if (stripped.startsWith('|')) {
      if (preservedTableSection) {
        const cells = tableCellsOf(line)
        if (isTableSeparator(cells)) {
          continue
        }
        if (!preservedTableHeaders) {
          preservedTableHeaders = cells
          continue
        }
        const tableTopics = formatPreservedTableRow(cells)
        out.push(...tableTopics)
        centralEmitted = true
        lastTopicIndent = 8 + ((tableTopics.length - 1) * 4)
        continue
      }
      continue
    }

    // Rule 6: top-level **Key:** value → "- Key: value" with URL wrapping.
    // The trailing-strip mirrors Python's `.rstrip(": ")` — repeatedly remove
    // any combination of ":" and " " characters from the end, so empty values
    // collapse "- Foo: " to "- Foo" without leaving stray punctuation.
    const boldMeta = stripped.match(BOLD_META_RE)
    if (boldMeta && !line.startsWith(' ') && !line.startsWith('\t')) {
      const key = boldMeta[1].trim()
      const val = boldMeta[2].trim().replace(URL_RE, '[L:$1]')
      const node = `- ${key}: ${val}`.replace(/[: ]+$/, '')
      out.push(node)
      centralEmitted = true
      lastTopicIndent = 0
      continue
    }

    // Rule 7: leading "* " bullet at any indent → rewrite to "- "
    if (LEADING_STAR_RE.test(line)) {
      const converted = line.replace(LEADING_STAR_RE, '$1- ')
      out.push(converted)
      centralEmitted = true
      lastTopicIndent = indentOf(converted)
      continue
    }

    // Rule 8: existing "- " bullet at any indent → keep as-is
    if (LEADING_DASH_RE.test(line)) {
      out.push(line)
      centralEmitted = true
      lastTopicIndent = indentOf(line)
      continue
    }

    // Rule 9: numbered list item ("1. text") → "- text" auto-promoted to a
    // child of the most recent topic. The target indent is the maximum of
    // the source indent (preserve user's explicit nesting) and one level
    // deeper than the last topic (so flat numbered lists under an H2 become
    // visual children, not siblings). Numbered-list emissions do not update
    // lastTopicIndent — successive items remain siblings of one another.
    const numMatch = line.match(NUMBERED_LIST_RE)
    if (numMatch) {
      const sourceIndent = numMatch[1].length
      const targetIndent = Math.max(sourceIndent, lastTopicIndent + 4)
      out.push(' '.repeat(targetIndent) + '- ' + numMatch[2])
      centralEmitted = true
      continue
    }

    // Rule 10: blank line → preserve. Blank lines are ignored by the parser
    // between same-level topics but help readability of the source.
    if (stripped === '') {
      out.push(line)
      preservedTableHeaders = null
      continue
    }

    // Rule 11: first non-blank line that did not match any rule above is the
    // implicit central topic (supports idempotent round-tripping of an
    // already-converted file where "# " has been stripped).
    if (!centralEmitted) {
      out.push(line)
      centralEmitted = true
      lastTopicIndent = -4
      continue
    }

    // Default: drop orphan free-text. Free-text paragraphs after the central
    // topic are not valid XMindMark content and would prevent the file from
    // converting on https://markxmind.js.org/.
  }

  return out.join('\n')
}
