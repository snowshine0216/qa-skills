// lib/strategy-test/insertionAnchor.mjs
function splitLines(content) {
  return content.split('\n')
}

function lineIsH2(line) {
  return /^## /.test(line)
}

function lineIsFenceOpen(line) {
  return /^```/.test(line)
}

function findFenceClose(lines, startIndex) {
  for (let i = startIndex + 1; i < lines.length; i++) {
    if (lineIsFenceOpen(lines[i])) return i
  }
  return -1
}

function parseSnippetSection(lines, headingIndex) {
  // Layout: ## heading, (optional blank), ```, ..., ```, (optional blank), Why:, Evidence:, ...
  let i = headingIndex + 1
  while (i < lines.length && lines[i].trim() === '') i++
  if (i >= lines.length || !lineIsFenceOpen(lines[i])) return null
  const closeIdx = findFenceClose(lines, i)
  if (closeIdx === -1) return null
  let j = closeIdx + 1
  while (j < lines.length && lines[j].trim() === '') j++
  if (j >= lines.length || !/^Why:/.test(lines[j])) return null
  const whyIdx = j
  j += 1
  while (j < lines.length && lines[j].trim() === '') j++
  if (j >= lines.length || !/^Evidence:/.test(lines[j])) return null
  const evidenceIdx = j
  // Advance end past Evidence line; include one trailing blank line if present
  let end = evidenceIdx + 1
  if (end < lines.length && lines[end].trim() === '') end++
  return { start: headingIndex, end }
}

export function findSnippetSections(content) {
  const lines = splitLines(content)
  const sections = []
  for (let i = 0; i < lines.length; i++) {
    if (!lineIsH2(lines[i])) continue
    const section = parseSnippetSection(lines, i)
    if (section) {
      sections.push(section)
      i = section.end - 1
    }
  }
  return sections
}

function findFirstNonSnippetHeadingAfter(lines, afterIndex, snippetRanges) {
  for (let i = Math.max(0, afterIndex); i < lines.length; i++) {
    if (!lineIsH2(lines[i])) continue
    const insideSnippet = snippetRanges.some((s) => i >= s.start && i < s.end)
    if (!insideSnippet) return i
  }
  return -1
}

function findHeaderBlockEnd(lines) {
  let lastRelated = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^Related:/.test(lines[i])) lastRelated = i
  }
  if (lastRelated === -1) return -1
  for (let i = lastRelated + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') return i + 1
  }
  return lastRelated + 1
}

export function computeInsertionIndex(content) {
  const lines = splitLines(content)
  const sections = findSnippetSections(content)

  if (sections.length > 0) {
    const last = sections[sections.length - 1]
    const nextHeading = findFirstNonSnippetHeadingAfter(lines, last.end, sections)
    if (nextHeading !== -1) return nextHeading
    return last.end
  }

  const headerEnd = findHeaderBlockEnd(lines)
  const nextHeading = findFirstNonSnippetHeadingAfter(lines, headerEnd === -1 ? 0 : headerEnd, [])
  if (nextHeading !== -1) return nextHeading
  if (headerEnd !== -1) return headerEnd
  return lines.length
}

export function insertSectionAtIndex(content, lineIndex, section) {
  const lines = splitLines(content)
  const before = lines.slice(0, lineIndex).join('\n')
  const after = lines.slice(lineIndex).join('\n')
  const joiner = before.length && !before.endsWith('\n') ? '\n' : ''
  const sectionWithNewline = section.endsWith('\n') ? section : `${section}\n`
  return (before ? `${before}${joiner}` : '') + sectionWithNewline + after
}
