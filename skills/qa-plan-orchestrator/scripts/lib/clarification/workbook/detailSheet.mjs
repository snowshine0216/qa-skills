import {
  alignCenter,
  alignLeftMid,
  alignLeftTop,
  fillGold,
  fillGrey,
  fillNavy,
  fillUser,
  fontBase,
  fontHeader,
  fontInput,
  fontMono,
  fontMuted,
  unlocked,
} from './styles.mjs'
import { applyColWidths, applyPageSetup, fillCell, note, protectSheet } from './sheetUtils.mjs'
import { allowedLabels, coordsDisplay, evidenceFirstRow, recommendedLabel } from './formulas.mjs'

const MACHINE_HEADERS = Object.freeze([
  'question_id',
  'claim_key',
  'claim_statement',
  'recommendation',
  'recommendation_rationale',
  'allowed_choices',
  'coverage_coordinates',
  'evidence',
  'blocking',
  'recommended_choice_id',
])

const USER_HEADERS = Object.freeze(['Other payload', 'Reject reason', 'Split coords', 'Correction'])

function writeDetailHeaders(sheet) {
  MACHINE_HEADERS.forEach((name, index) => {
    fillCell(sheet, `${String.fromCharCode(65 + index)}1`, name, {
      font: fontHeader, fill: fillNavy, alignment: alignCenter,
    })
  })
  USER_HEADERS.forEach((name, index) => {
    const letter = String.fromCharCode(75 + index)
    const cell = fillCell(sheet, `${letter}1`, name, {
      font: fontHeader, fill: fillGold, alignment: alignCenter,
    })
    note(cell, name === 'Other payload'
      ? 'Prefer Questions Other feedback. This unlocked column remains an optional fallback, not a formula.'
      : 'Only if Questions Cue is needs_fix for Other or Reject.')
  })
}

function writeDetailRow(sheet, packet, item, row) {
  const evRow = evidenceFirstRow(packet, item.question_id)
  fillCell(sheet, `A${row}`, item.question_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
  fillCell(sheet, `B${row}`, item.claim_key, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
  fillCell(sheet, `C${row}`, item.claim_statement, { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `D${row}`, recommendedLabel(item), { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `E${row}`, item.recommendation_rationale, { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `F${row}`, allowedLabels(item), { font: fontMuted, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `G${row}`, coordsDisplay(item), { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `H${row}`, `Evidence row ${evRow}`, { font: fontBase, fill: fillGrey, alignment: alignLeftMid })
  fillCell(sheet, `I${row}`, 'TRUE', { font: fontBase, fill: fillGrey, alignment: alignCenter })
  fillCell(sheet, `J${row}`, item.recommended_choice_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
  ;['K', 'L', 'M', 'N'].forEach((letter) => {
    fillCell(sheet, `${letter}${row}`, null, {
      font: fontInput, fill: fillUser, alignment: alignLeftTop, protection: unlocked,
    })
  })
  sheet.getRow(row).height = 64
}

export async function addDetailSheet(book, packet) {
  const sheet = book.addWorksheet('QuestionDetail', { properties: { tabColor: { argb: 'FF5B9BD5' } } })
  writeDetailHeaders(sheet)
  const items = packet.items || []
  items.forEach((item, index) => writeDetailRow(sheet, packet, item, index + 2))
  applyColWidths(sheet, {
    A: 16, B: 16, C: 42, D: 36, E: 42, F: 42, G: 40, H: 18, I: 10, J: 16,
    K: 22, L: 18, M: 18, N: 18,
  })
  const last = 1 + items.length
  if (last >= 2) {
    sheet.dataValidations.add(`L2:L${last}`, {
      type: 'list',
      allowBlank: true,
      formulae: ['"wrong_claim,wrong_property,must_split,not_implicated"'],
      showErrorMessage: true,
      errorTitle: 'Reject reason',
      error: 'Reject reason is required when Questions Choice is Reject question.',
    })
    sheet.autoFilter = { from: 'A1', to: `N${last}` }
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  applyPageSetup(sheet, { printArea: `A1:N${last}`, printTitlesRow: '1:1' })
  await protectSheet(sheet, { allowFilter: true })
  return sheet
}
