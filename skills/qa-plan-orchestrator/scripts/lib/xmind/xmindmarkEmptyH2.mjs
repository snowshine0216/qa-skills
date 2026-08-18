/**
 * Post-pass: drop H2-origin root topics that ended up childless (tables under
 * them were dropped) so they do not become fake first-level XMind categories.
 * Trailing childless H2s with no later sibling stay — they are the last topic
 * in the file, not a competing P1 category.
 */

function topicIndent(line) {
  const match = line.match(/^(\s*)- /)
  return match ? match[1].length : null
}

function isBlankLine(line) {
  return line.trim() === ''
}

function followingTopicIndents(lines, index) {
  return lines.slice(index + 1)
    .filter((line) => !isBlankLine(line))
    .map(topicIndent)
    .filter((indent) => indent !== null)
}

function hasNestedChild(lines, index) {
  const indent = topicIndent(lines[index])
  const next = followingTopicIndents(lines, index)[0]
  return indent !== null && next !== undefined && next > indent
}

function hasLaterSibling(lines, index) {
  const indent = topicIndent(lines[index])
  return followingTopicIndents(lines, index).some((next) => next <= indent)
}

function shouldOmitH2Origin(lines, index) {
  return !hasNestedChild(lines, index) && hasLaterSibling(lines, index)
}

export function omitEmptyH2OriginRoots(lines, h2OriginIndexes) {
  const omit = new Set(h2OriginIndexes.filter((index) => shouldOmitH2Origin(lines, index)))
  if (omit.size === 0) return lines
  return lines.filter((line, index) => !omit.has(index) && !(isBlankLine(line) && omit.has(index + 1)))
}
