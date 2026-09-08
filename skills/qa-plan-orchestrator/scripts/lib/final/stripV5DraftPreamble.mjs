// PURE: drop leftover v5 title, template SHA comment, Field table, and
// `## Coverage Draft` heading from a source draft body before Phase 7 prepends
// the deterministic header.
const FEATURE_TITLE_RE = /^Feature QA Plan \([^)]+\)\s*$/
const TEMPLATE_SHA_COMMENT_RE = /^<!--\s*template_sha256:.*?-->\s*$/
const FIELD_TABLE_HEADER_RE = /^\|\s*Field\s*\|\s*Value\s*\|/
const COVERAGE_DRAFT_HEADING_RE = /^## Coverage Draft\s*$/

function firstNonEmptyIndex(lines) {
  return lines.findIndex((line) => line.trim() !== '')
}

function firstHeadingIndex(lines) {
  return lines.findIndex((line) => line.startsWith('## '))
}

function dropAt(lines, index) {
  if (index < 0) return lines
  return [...lines.slice(0, index), ...lines.slice(index + 1)]
}

function dropFeatureQaPlanTitle(lines) {
  const idx = firstNonEmptyIndex(lines)
  if (idx === -1 || !FEATURE_TITLE_RE.test(lines[idx])) return lines
  return dropAt(lines, idx)
}

function dropTopTemplateShaComments(lines) {
  const headingIdx = firstHeadingIndex(lines)
  const limit = headingIdx === -1 ? lines.length : headingIdx
  return lines.filter((line, i) => i >= limit || !TEMPLATE_SHA_COMMENT_RE.test(line.trim()))
}

function tableEndAfter(lines, start, limit) {
  const afterRows = lines.slice(start, limit).findIndex((line) => !line.trim().startsWith('|'))
  const end = afterRows === -1 ? limit : start + afterRows
  return end < lines.length && lines[end].trim() === '' ? end + 1 : end
}

function dropLeadingFieldTable(lines) {
  const headingIdx = firstHeadingIndex(lines)
  const limit = headingIdx === -1 ? lines.length : headingIdx
  const tableStart = lines.findIndex((line, i) => i < limit && FIELD_TABLE_HEADER_RE.test(line.trim()))
  if (tableStart === -1) return lines
  return [...lines.slice(0, tableStart), ...lines.slice(tableEndAfter(lines, tableStart, limit))]
}

function dropCoverageDraftHeading(lines) {
  return dropAt(lines, lines.findIndex((line) => COVERAGE_DRAFT_HEADING_RE.test(line)))
}

function dropLeadingBlankLines(lines) {
  const idx = firstNonEmptyIndex(lines)
  return idx <= 0 ? lines : lines.slice(idx)
}

export function stripV5DraftPreamble(body) {
  const withoutTitle = dropFeatureQaPlanTitle(String(body ?? '').split('\n'))
  const withoutComments = dropTopTemplateShaComments(withoutTitle)
  const withoutTable = dropLeadingFieldTable(withoutComments)
  const withoutLeadingBlanks = dropLeadingBlankLines(withoutTable)
  return dropCoverageDraftHeading(withoutLeadingBlanks).join('\n')
}
