import { emittedRowFingerprint } from '../digest.mjs'
import {
  alignCenter,
  alignLeftTop,
  fillAmber,
  fillGold,
  fillGrey,
  fillHeaderDark,
  fillNavy,
  fillUser,
  fontBase,
  fontFormula,
  fontHeader,
  fontInput,
  fontMono,
  thickLeftBorder,
  unlocked,
} from './styles.mjs'
import { applyColWidths, applyPageSetup, fillCell, freezeAt, note, protectSheet } from './sheetUtils.mjs'
import {
  choiceIdFormula,
  cueFormula,
  liveFingerprintFormula,
  recommendedLabel,
  statusFormula,
  tamperFormula,
  vacatedFormula,
} from './formulas.mjs'

const HEADERS = Object.freeze([
  '#', 'Kind', 'Property', 'Question', 'Why this blocks',
  'Choice', 'Status', 'Cue',
  'choice_id', 'Vacated', 'question_id', 'tamper', 'live_fingerprint', 'emitted_fingerprint',
  'Other feedback',
])

function applicabilityRows(items) {
  const rows = {}
  items.forEach((item, index) => {
    if (item.implicated_property === 'applicability') rows[item.claim_key] = index + 2
  })
  return rows
}

function headerNote(name) {
  if (name === 'Other feedback') {
    return 'Type feedback here when Choice is Other so Status can be accepted.'
  }
  if (name === 'Choice') {
    return 'User-owned. Unlocked. Pick a label. Other feedback is column O; Reject extras are on QuestionDetail.'
  }
  if (name === 'Status' || name === 'Cue') {
    return 'Formula preview. Locked. Validator wins on ingest.'
  }
  return 'Machine-owned. Locked. Do not edit.'
}

function writeHeaders(sheet) {
  sheet.getRow(1).height = 32
  HEADERS.forEach((name, index) => {
    const letter = String.fromCharCode(65 + index)
    const isUser = name === 'Choice' || name === 'Other feedback'
    const isDerived = name === 'Status' || name === 'Cue'
    const fill = isUser ? fillGold : isDerived ? fillHeaderDark : fillNavy
    const cell = fillCell(sheet, `${letter}1`, name, { font: fontHeader, fill, alignment: alignCenter })
    note(cell, headerNote(name))
  })
}

function writeContext(sheet, item, row) {
  const kindFill = item.kind === 'contradictory_evidence' ? fillAmber : fillGrey
  const values = [item.priority, item.kind, item.implicated_property, item.question_text, item.why_blocking]
  values.forEach((value, index) => {
    const letter = String.fromCharCode(65 + index)
    const cell = fillCell(sheet, `${letter}${row}`, value, {
      font: fontBase,
      fill: index === 1 ? kindFill : fillGrey,
      alignment: index === 0 ? alignCenter : alignLeftTop,
      border: index === 0 ? thickLeftBorder : undefined,
    })
    if (index === 3) note(cell, `Claim: ${item.claim_statement}\nRecommend: ${recommendedLabel(item)}`)
  })
}

function writeItemRow(sheet, item, row, lastChoiceRow, appRows) {
  writeContext(sheet, item, row)
  fillCell(sheet, `F${row}`, null, {
    font: fontInput, fill: fillUser, alignment: alignLeftTop, protection: unlocked, border: thickLeftBorder,
  })
  fillCell(sheet, `O${row}`, null, {
    font: fontInput, fill: fillUser, alignment: alignLeftTop, protection: unlocked, border: thickLeftBorder,
  })
  fillCell(sheet, `I${row}`, choiceIdFormula(row, lastChoiceRow), { font: fontMono, alignment: alignCenter })
  fillCell(sheet, `J${row}`, vacatedFormula(row, appRows[item.claim_key]), { font: fontFormula, alignment: alignCenter })
  fillCell(sheet, `G${row}`, statusFormula(row), { font: fontFormula, alignment: alignCenter })
  fillCell(sheet, `H${row}`, cueFormula(row), { font: fontFormula, alignment: alignCenter })
  fillCell(sheet, `K${row}`, item.question_id, { font: fontMono, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `M${row}`, liveFingerprintFormula(row), { font: fontMono, alignment: alignLeftTop })
  fillCell(sheet, `N${row}`, emittedRowFingerprint(item), { font: fontMono, fill: fillGrey, alignment: alignLeftTop })
  fillCell(sheet, `L${row}`, tamperFormula(row), { font: fontFormula, alignment: alignCenter })
  sheet.getRow(row).height = 72
}

function decorateQuestions(sheet, last) {
  applyColWidths(sheet, {
    A: 6, B: 22, C: 18, D: 54, E: 36, F: 42, G: 18, H: 14,
    I: 16, J: 12, K: 14, L: 12, M: 20, N: 20, O: 42,
  })
  if (last >= 2) {
    sheet.autoFilter = { from: 'A1', to: `O${last}` }
    sheet.dataValidations.add(`F2:F${last}`, {
      type: 'list',
      allowBlank: true,
      formulae: ['INDIRECT("list_"&$K2)'],
      showErrorMessage: true,
      errorTitle: 'Choice not on the list',
      error: "Pick a label from this question's list. Ingest maps the label to choice_id.",
      showInputMessage: true,
      promptTitle: 'Select a choice',
      prompt: 'Editable cells on Questions are Choice and Other feedback. Unknown and Reject question do not close.',
    })
  }
  freezeAt(sheet, 5, 1, 'F2')
  ;['I', 'J', 'K', 'L', 'M', 'N'].forEach((letter) => { sheet.getColumn(letter).hidden = true })
  applyPageSetup(sheet, { printArea: `A1:H${last}&&O1:O${last}`, printTitlesRow: '1:1' })
}

export async function addQuestionsSheet(book, packet) {
  const sheet = book.addWorksheet('Questions', { properties: { tabColor: { argb: 'FFB45F06' } } })
  const items = packet.items || []
  const last = 1 + items.length
  const lastChoiceRow = 1 + items.reduce((sum, item) => sum + (item.choices || []).length, 0)
  const appRows = applicabilityRows(items)
  writeHeaders(sheet)
  items.forEach((item, index) => writeItemRow(sheet, item, index + 2, lastChoiceRow, appRows))
  decorateQuestions(sheet, last)
  await protectSheet(sheet, { allowFilter: true })
  return sheet
}
