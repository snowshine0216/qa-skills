/**
 * Pure converter: standard Markdown qa_plan_final.md → XMindMark text.
 *
 * Mirrors skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py rule-for-rule
 * so the output is byte-identical for any input the operator has already validated.
 *
 * The rules below are tried in order; the first match wins. See
 * docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md
 * for the full rule table and rationale.
 */

const BOLD_META_RE = /^\*\*([^*]+):\*\*\s*(.*)$/
const URL_RE = /(https?:\/\/\S+)/g
const LEADING_STAR_RE = /^(\s*)\* /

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

  for (const line of lines) {
    const stripped = line.trim()

    // Rule 1: H1 → central topic (strip leading "# ")
    if (line.startsWith('# ')) {
      out.push(line.slice(2))
      continue
    }

    // Rule 2: H2 → blank line + root-level topic
    if (line.startsWith('## ')) {
      out.push('')
      out.push('- ' + line.slice(3).trim())
      continue
    }

    // Rule 3: H3 → 4-space-indented subtopic
    if (line.startsWith('### ')) {
      out.push('    - ' + line.slice(4).trim())
      continue
    }

    // Rule 4: bare "---" separator → drop
    if (stripped === '---') {
      continue
    }

    // Rule 5: Markdown table rows → drop
    if (stripped.startsWith('|')) {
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
      continue
    }

    // Rule 7: rewrite any leading "* " bullet (at any indent) to "- "
    out.push(line.replace(LEADING_STAR_RE, '$1- '))
  }

  return out.join('\n')
}
