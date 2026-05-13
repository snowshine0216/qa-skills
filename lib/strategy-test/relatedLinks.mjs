// lib/strategy-test/relatedLinks.mjs
//
// Maintains the "Related:" or "**Related:**" header line in a domain doc.
// The line may be in either of two forms (both used historically):
//   Related: ./foo.md ./bar.md
//   **Related:** [./foo.md](./foo.md), [./bar.md](./bar.md)
//
// We preserve whichever form the file is already using. New files (no
// existing Related line) default to the bold-markdown form so the wiki
// converges on a single convention over time.

const PLAIN_PREFIX = /^Related:\s*/
const BOLD_PREFIX  = /^\*\*Related:\*\*\s*/
const BOLD_PURPOSE_PREFIX  = /^\*\*Purpose:\*\*/
const PLAIN_PURPOSE_PREFIX = /^Purpose:/

function detectFormat(line) {
  if (BOLD_PREFIX.test(line))  return 'bold'
  if (PLAIN_PREFIX.test(line)) return 'plain'
  return null
}

function parseTokens(line, format) {
  if (format === 'plain') {
    const rest = line.replace(PLAIN_PREFIX, '').trim()
    if (!rest) return []
    return rest.split(/\s+/)
  }
  if (format === 'bold') {
    const rest = line.replace(BOLD_PREFIX, '').trim()
    if (!rest) return []
    const tokens = []
    const re = /\[[^\]]+\]\(([^)]+)\)/g
    let m
    while ((m = re.exec(rest)) !== null) tokens.push(m[1])
    return tokens
  }
  return []
}

function renderLine(tokens, format) {
  if (format === 'bold' || format === undefined) {
    if (!tokens || tokens.length === 0) return '**Related:**'
    const linked = tokens.map((t) => `[${t}](${t})`).join(', ')
    return `**Related:** ${linked}`
  }
  if (!tokens || tokens.length === 0) return 'Related:'
  return `Related: ${tokens.join(' ')}`
}

// Exposed for tests / backward compat (some callers may import these names).
export function parseRelatedLine(line) {
  const format = detectFormat(line)
  if (!format) return []
  return parseTokens(line, format)
}

export function mergeRelatedTokens(existing, additions) {
  const set = new Set([...(existing || []), ...(additions || [])])
  return [...set].sort()
}

export function renderRelatedLine(tokens, format = 'bold') {
  return renderLine(tokens, format)
}

export function updateRelatedInContent(content, additions) {
  const lines = content.split('\n')
  const relatedIndex = lines.findIndex((l) => BOLD_PREFIX.test(l) || PLAIN_PREFIX.test(l))
  if (relatedIndex !== -1) {
    const format = detectFormat(lines[relatedIndex])
    const merged = mergeRelatedTokens(parseTokens(lines[relatedIndex], format), additions)
    if (merged.length === 0 && parseTokens(lines[relatedIndex], format).length === 0) return content
    const rendered = renderLine(merged, format)
    if (lines[relatedIndex] === rendered) return content
    const next = [...lines]
    next[relatedIndex] = rendered
    return next.join('\n')
  }

  const purposeIndex = lines.findIndex(
    (l) => BOLD_PURPOSE_PREFIX.test(l) || PLAIN_PURPOSE_PREFIX.test(l),
  )
  const format = purposeIndex !== -1 && BOLD_PURPOSE_PREFIX.test(lines[purposeIndex])
    ? 'bold'
    : (purposeIndex !== -1 ? 'plain' : 'bold')
  const rendered = renderLine(mergeRelatedTokens([], additions), format)
  if (purposeIndex !== -1) {
    const next = [...lines.slice(0, purposeIndex + 1), rendered, ...lines.slice(purposeIndex + 1)]
    return next.join('\n')
  }
  return `${rendered}\n${content}`
}
