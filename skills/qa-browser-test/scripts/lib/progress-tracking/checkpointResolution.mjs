import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { isFenceDelimiter, isSectionHeader, V2_SECTION_KEYS } from './progressGrammar.mjs'
import { findUnitBlockSpans } from './progressFragment.mjs'
const glyphs = { ' ': 'pending', x: 'pass', X: 'pass', '!': 'fail', '~': 'blocked' }
export function checkpointDescription(presentation, unitId, checkId) {
  const entries = presentation?.entries?.filter((e) => e.unit_id === unitId && e.check_id === checkId) || []
  if (entries.length !== 1) throw checkpointError('CHECKPOINT_PRESENTATION_MEMBERSHIP', { unitId, checkId })
  return entries[0].text
}
export function resolveCheckpointRows({ unitId, lines, presentation, expectedCheckIds, requireOrder = true }) {
  if (!presentation) throw checkpointError('CHECKPOINT_PRESENTATION_REQUIRED', { unitId })
  const entries = presentation.entries.filter((e) => e.unit_id === unitId)
  const seen = new Set()
  const rows = lines.filter((line) => line.trim() !== '').map((line) => {
    const match = line.match(/^- \[(.)\] (.+)$/u)
    if (!match) throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unitId })
    if (!Object.hasOwn(glyphs, match[1])) throw checkpointError('CHECKPOINT_GLYPH_INVALID', { unitId })
    const candidates = entries.filter((e) => e.text === match[2])
    if (candidates.length > 1) throw checkpointError('CHECKPOINT_DESCRIPTION_AMBIGUOUS', { unitId })
    if (!candidates.length) throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unitId })
    const { check_id, text } = candidates[0]
    if (seen.has(check_id)) throw checkpointError('CHECKPOINT_ROW_DUPLICATE', { unitId, checkId: check_id })
    seen.add(check_id)
    const status = glyphs[match[1]]
    return { check_id, status, done: status === 'pass', description: text }
  })
  if (rows.length !== expectedCheckIds.length || expectedCheckIds.some((id) => !seen.has(id))) {
    throw checkpointError('CHECKPOINT_ROW_MISSING', { unitId })
  }
  if (requireOrder && rows.some((r, i) => r.check_id !== expectedCheckIds[i])) throw checkpointError('CHECKPOINT_ROW_ORDER', { unitId })
  return rows
}

function uniqueChecksSection(lines, start, limit, unitId) {
  let inFence = false
  const sections = []
  for (let i = start + 1; i < limit; i += 1) {
    const fence = isFenceDelimiter(lines[i])
    if (fence) inFence = !inFence
    if (!inFence && !fence && isSectionHeader(lines[i], V2_SECTION_KEYS) === 'Checks') sections.push(i)
  }
  if (sections.length > 1) throw checkpointError('CHECKPOINT_CHECKS_SECTION_DUPLICATE', { unitId })
  if (!sections.length) throw checkpointError('CHECKPOINT_ROW_MISSING', { unitId })
  if (lines[sections[0]] !== '**Checks:**') throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unitId })
  return sections[0]
}

export function updateProseCheckpoint(md, checkId, status, { checkpointPresentation, unitId, coverageManifest }) {
  checkpointDescription(checkpointPresentation, unitId, checkId)
  if (!coverageManifest) throw checkpointError('CHECKPOINT_PRESENTATION_REQUIRED')
  const lines = md.split('\n')
  const spans = findUnitBlockSpans(lines).filter((span) => span.id === unitId)
  if (spans.length > 1) throw checkpointError('CHECKPOINT_ROW_DUPLICATE', { unitId })
  let fenced = false
  const headers = lines.flatMap((line, i) => {
    const fence = isFenceDelimiter(line)
    const inside = fenced || fence
    if (fence) fenced = !fenced
    return !inside && line.startsWith(`### ${unitId} — `) ? [i] : []
  })
  const anchor = spans[0]?.start
  const limit = spans[0]?.end ?? lines.length
  const unitHeaders = headers.filter((index) => index > (anchor ?? -1) && index < limit)
  const start = unitHeaders.length === 1 ? unitHeaders[0] : -1
  if (unitHeaders.length !== 1) throw checkpointError(unitHeaders.length ? 'CHECKPOINT_ROW_DUPLICATE' : 'CHECKPOINT_ROW_MISSING', { unitId })
  if (start < 0) throw checkpointError('CHECKPOINT_ROW_MISSING', { unitId })
  const checksStart = uniqueChecksSection(lines, start, limit, unitId)
  let inFence = false
  const nextSection = lines.findIndex((line, i) => {
    if (i <= checksStart || i >= limit) return false
    const fence = isFenceDelimiter(line)
    if (fence) inFence = !inFence
    return !inFence && !fence && /^\*\*[^*]+:\*\*/.test(line)
  })
  const checksEnd = nextSection < 0 ? limit : nextSection
  const body = lines.slice(checksStart + 1, checksEnd)
  resolveCheckpointRows({ unitId, lines: body, presentation: checkpointPresentation,
    expectedCheckIds: coverageManifest.checks.filter((c) => c.unit_id === unitId).map((c) => c.check_id) })
  const description = checkpointDescription(checkpointPresentation, unitId, checkId)
  const target = lines.findIndex((line, i) => i > checksStart && i < checksEnd && line.slice(6) === description)
  const glyph = { pass: 'x', fail: '!', blocked: '~', pending: ' ', conditional: ' ', invalidated: ' ', in_progress: ' ', flaky: '!' }[status]
  if (glyph === undefined || target < 0) throw checkpointError('CHECKPOINT_GLYPH_INVALID', { unitId, checkId })
  return lines.map((line, i) => i === target ? `- [${glyph}] ${description}` : line).join('\n')
}
