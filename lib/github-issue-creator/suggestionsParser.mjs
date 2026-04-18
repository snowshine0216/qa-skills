// Pure: parse an improvement_suggestions.md file into structured entries.
// Schema per design spec §"Improvement suggestion schema".

const HEADING = /^## (\d+)\.\s+(.+)$/gm
const META_BLOCK = /<!--\s*suggestion-meta([\s\S]*?)-->/

/**
 * Parse an improvement_suggestions.md file into structured entries.
 * Input is expected to be agent-generated; fenced-code-block headings are NOT
 * stripped and may produce spurious matches.
 */
export function parseSuggestions(markdown) {
  const list = []
  const matches = [...markdown.matchAll(HEADING)]
  for (const [i, m] of matches.entries()) {
    const number = Number(m[1])
    const title = m[2].trim()
    const start = m.index + m[0].length
    const end = matches[i + 1]?.index ?? markdown.length
    const chunk = markdown.slice(start, end)

    const metaMatch = chunk.match(META_BLOCK)
    if (!metaMatch) continue

    const meta = {}
    for (const line of metaMatch[1].split('\n')) {
      const fieldMatch = line.match(/^\s*(\w+):\s*(.+?)\s*$/)
      if (fieldMatch) meta[fieldMatch[1]] = fieldMatch[2]
    }
    if (!meta.category || !meta.severity || !meta.suggested_issue_title) continue

    const body = chunk.replace(META_BLOCK, '').trim()
    list.push({ number, title, meta, body })
  }
  return list
}
