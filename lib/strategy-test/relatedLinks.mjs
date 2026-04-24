// lib/strategy-test/relatedLinks.mjs
const RELATED_PREFIX = /^Related:\s*/

export function parseRelatedLine(line) {
  if (!/^Related:/.test(line)) return []
  const rest = line.replace(RELATED_PREFIX, '').trim()
  if (!rest) return []
  return rest.split(/\s+/)
}

export function mergeRelatedTokens(existing, additions) {
  const set = new Set([...(existing || []), ...(additions || [])])
  return [...set].sort()
}

export function renderRelatedLine(tokens) {
  if (!tokens || tokens.length === 0) return 'Related:'
  return `Related: ${tokens.join(' ')}`
}

export function updateRelatedInContent(content, additions) {
  const lines = content.split('\n')
  const relatedIndex = lines.findIndex((l) => /^Related:/.test(l))
  if (relatedIndex !== -1) {
    const merged = mergeRelatedTokens(parseRelatedLine(lines[relatedIndex]), additions)
    if (merged.length === 0 && parseRelatedLine(lines[relatedIndex]).length === 0) return content
    const rendered = renderRelatedLine(merged)
    if (lines[relatedIndex] === rendered) return content
    const next = [...lines]
    next[relatedIndex] = rendered
    return next.join('\n')
  }

  const purposeIndex = lines.findIndex((l) => /^Purpose:/.test(l))
  const rendered = renderRelatedLine(mergeRelatedTokens([], additions))
  if (purposeIndex !== -1) {
    const next = [...lines.slice(0, purposeIndex + 1), rendered, ...lines.slice(purposeIndex + 1)]
    return next.join('\n')
  }
  return `${rendered}\n${content}`
}
