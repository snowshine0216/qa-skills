import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { isFenceDelimiter, isSectionHeader, V2_SECTION_KEYS } from './progressGrammar.mjs'

function sectionBoundaries(lines) {
  let inFence = false
  return lines.flatMap((line, index) => {
    const fence = isFenceDelimiter(line)
    const key = !inFence && !fence ? isSectionHeader(line, V2_SECTION_KEYS) : null
    if (fence) inFence = !inFence
    return key ? [{ index, key }] : []
  })
}

// Rewrite only the canonical Checks body; fenced examples remain opaque.
export function rewriteCheckpointChecksSection(block, unitId, rewriteRows) {
  const lines = block.split('\n')
  const checks = sectionBoundaries(lines).filter(({ key }) => key === 'Checks')
  if (checks.length > 1) throw checkpointError('CHECKPOINT_CHECKS_SECTION_DUPLICATE', { unitId })
  if (checks.length === 0) throw checkpointError('CHECKPOINT_ROW_MISSING', { unitId })
  const { index: start } = checks[0]
  if (lines[start] !== '**Checks:**') throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unitId })
  const end = sectionBoundaries(lines.slice(start + 1)).map(({ index }) => index + start + 1)[0] ?? lines.length
  const sectionRows = lines.slice(start + 1, end)
  const contentEnd = sectionRows.findLastIndex((row) => row.trim() !== '') + 1
  const rows = rewriteRows(sectionRows.slice(0, contentEnd))
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'string')) {
    throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unitId })
  }
  return [...lines.slice(0, start + 1), ...rows, ...sectionRows.slice(contentEnd), ...lines.slice(end)].join('\n')
}
