// PURE: render and place the Change-impact findings section.
import { stripSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'

export const FINDINGS_HEADING = '## Change-impact findings'
export const EMPTY_STATE_SENTENCE = 'No Change-impact findings minted'
export const FINDINGS_COLUMNS = Object.freeze([
  'change_id', 'kind', 'subject', 'mint', 'state', 'status', 'covers', 'reason',
])
export const FINDINGS_HEADER_LINE = `| ${FINDINGS_COLUMNS.join(' | ')} |`
export const FINDINGS_SEPARATOR_LINE = `| ${FINDINGS_COLUMNS.map(() => '---').join(' | ')} |`

const STA_HEADING = '## Source Traceability Audit'
const JST_HEADING = '## Journey Synthesis Table'
const COLUMNS = FINDINGS_COLUMNS

function dash(value) {
  const text = String(value ?? '').trim()
  return text || '—'
}

function renderRow(row) {
  const cells = COLUMNS.map((name) => dash(row[name]).replace(/\|/g, '\\|'))
  return `| ${cells.join(' | ')} |`
}

export function renderFindings(rows) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) return `${FINDINGS_HEADING}\n\n${EMPTY_STATE_SENTENCE}\n`
  const table = [FINDINGS_HEADER_LINE, FINDINGS_SEPARATOR_LINE, ...list.map(renderRow)].join('\n')
  return `${FINDINGS_HEADING}\n\n${table}\n`
}

function headingIndex(text, heading) {
  const match = text.match(new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'))
  return match ? match.index : -1
}

function nextHeadingIndex(text, from) {
  const rest = text.slice(from)
  const match = rest.match(/\n##\s+/)
  return match ? from + match.index + 1 : text.length
}

function insertAt(text, index, block) {
  const prefix = text.slice(0, index).trimEnd()
  const suffix = text.slice(index).trimStart()
  return `${prefix}\n\n${block.trim()}\n\n${suffix}`.replace(/\n{3,}/g, '\n\n')
}

export function insertChangeImpactSection(planText, sectionMarkdown) {
  const stripped = stripSection(String(planText ?? ''), FINDINGS_HEADING)
  const section = String(sectionMarkdown ?? '').trim()
  const staAt = headingIndex(stripped, STA_HEADING)
  if (staAt >= 0) {
    return insertAt(stripped, nextHeadingIndex(stripped, staAt + STA_HEADING.length), section)
  }
  const jstAt = headingIndex(stripped, JST_HEADING)
  if (jstAt >= 0) return insertAt(stripped, jstAt, section)
  const trimmed = stripped.trimEnd()
  return `${trimmed}\n\n${section}\n`
}
