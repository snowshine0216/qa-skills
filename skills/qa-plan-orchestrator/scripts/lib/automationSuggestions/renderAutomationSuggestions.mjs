// PURE: render and place the Automation suggestions section after JST.
import { stripSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'

export const AUTOMATION_HEADING = '## Automation suggestions'
export const UNIT_HEADING = '### Unit-coverage suggestions'
export const E2E_HEADING = '### E2e-coverage suggestions'
export const EMPTY_UNIT_SENTENCE = 'No unit-coverage suggestions'
export const EMPTY_E2E_SENTENCE = 'No e2e-coverage suggestions'
export const UNIT_COLUMNS = Object.freeze([
  'change_id', 'repo', 'path', 'function', 'cases', 'sentinel', 'state',
])
export const E2E_COLUMNS = Object.freeze([
  'change_id', 'surface', 'mode', 'transition', 'oracle', 'sentinel', 'fixture_role', 'skip', 'state',
])
export const UNIT_HEADER_LINE = `| ${UNIT_COLUMNS.join(' | ')} |`
export const E2E_HEADER_LINE = `| ${E2E_COLUMNS.join(' | ')} |`
export const UNIT_SEPARATOR_LINE = `| ${UNIT_COLUMNS.map(() => '---').join(' | ')} |`
export const E2E_SEPARATOR_LINE = `| ${E2E_COLUMNS.map(() => '---').join(' | ')} |`

const JST_HEADING = '## Journey Synthesis Table'

function dash(value) {
  const text = String(value ?? '').trim()
  return text || '—'
}

function renderRow(columns, row) {
  return `| ${columns.map((name) => dash(row[name]).replace(/\|/g, '\\|')).join(' | ')} |`
}

function renderHalf(heading, emptySentence, header, separator, columns, rows) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) return `${heading}\n\n${emptySentence}`
  return `${heading}\n\n${[header, separator, ...list.map((row) => renderRow(columns, row))].join('\n')}`
}

export function renderAutomationSuggestions({ unitRows = [], e2eRows = [] } = {}) {
  const unit = renderHalf(
    UNIT_HEADING, EMPTY_UNIT_SENTENCE, UNIT_HEADER_LINE, UNIT_SEPARATOR_LINE, UNIT_COLUMNS, unitRows,
  )
  const e2e = renderHalf(
    E2E_HEADING, EMPTY_E2E_SENTENCE, E2E_HEADER_LINE, E2E_SEPARATOR_LINE, E2E_COLUMNS, e2eRows,
  )
  return `${AUTOMATION_HEADING}\n\n${unit}\n\n${e2e}\n`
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

export function insertAutomationSuggestionsSection(planText, sectionMarkdown) {
  const stripped = stripSection(String(planText ?? ''), AUTOMATION_HEADING)
  const section = String(sectionMarkdown ?? '').trim()
  const jstAt = headingIndex(stripped, JST_HEADING)
  if (jstAt >= 0) {
    return insertAt(stripped, nextHeadingIndex(stripped, jstAt + JST_HEADING.length), section)
  }
  return `${stripped.trimEnd()}\n\n${section}\n`
}
