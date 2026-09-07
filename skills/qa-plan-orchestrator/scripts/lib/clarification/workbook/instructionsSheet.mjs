import {
  alignCenter,
  alignLeftMid,
  fillAmber,
  fillBanner,
  fillGreen,
  fillGrey,
  fillRed,
  fillTeal,
  fillUser,
  fillWhite,
  fontBanner,
  fontBase,
  fontInput,
  fontLabel,
  fontTitle,
} from './styles.mjs'
import { applyColWidths, applyPageSetup, fillCell, protectSheet } from './sheetUtils.mjs'

const STEPS = Object.freeze([
  ['1. Open Summary', 'Confirm schema_version is qa-clarification/v1 and Closure preview is HALT before you start.'],
  ['2. Filter Questions', 'Frozen context is columns A–E. Editable columns are Choice and Other feedback. Status and Cue are formulas.'],
  ['3. Answer every row', 'Pick a dropdown label. If none suffice, pick Other and type your opinion in Other feedback. Status becomes accepted when that cell is non-empty. Unknown and Reject question still do not close.'],
  ['4. Only if Cue is needs_fix', 'Reject extras remain on QuestionDetail. Other feedback is on Questions. Envelope still stamped on ingest.'],
  ['5. Check Status and Cue', 'Preview only. Ingest recomputes status; the validator wins.'],
  ['6. Save this file', 'A later resume reads this same path. Grey cells, Choices, Evidence, and _Machine are machine-owned.'],
])

const DOS = Object.freeze([
  'Update the original workbook in place.',
  'Use the dropdown labels; ingest maps them to choice_id.',
  'If you pick Other, type feedback in Other feedback so Status can be accepted.',
  'Leave a sibling unanswered when applicability is not_applicable; it previews vacated.',
])

const DONTS = Object.freeze([
  'Do not create a parallel answers workbook or paste answers in chat.',
  'Do not edit grey cells, Choices, Evidence, or _Machine.',
  'Do not treat Unknown, observation, or implementation as a close.',
  'Do not leave Other feedback blank after picking Other.',
])

function writeBanner(sheet) {
  sheet.mergeCells('A1:E1')
  fillCell(sheet, 'A1', 'Clarification workbook (qa-clarification/v1 projection)', {
    font: fontBanner, fill: fillBanner, alignment: alignCenter,
  })
  sheet.getRow(1).height = 28
  sheet.mergeCells('A2:E2')
  fillCell(sheet, 'A2', 'Edit this original file. Do not Save As a parallel answers workbook.', {
    font: { name: 'Arial', size: 12, bold: true, color: { argb: 'FF1B365D' } },
    fill: fillAmber,
    alignment: alignLeftMid,
  })
}

function writeSteps(sheet) {
  sheet.mergeCells('A4:E4')
  fillCell(sheet, 'A4', 'How to review', { font: fontTitle, fill: fillWhite, alignment: alignLeftMid })
  STEPS.forEach(([title, body], index) => {
    const row = 5 + index
    fillCell(sheet, `A${row}`, title, { font: fontLabel, fill: fillTeal, alignment: alignLeftMid })
    sheet.mergeCells(`B${row}:E${row}`)
    fillCell(sheet, `B${row}`, body, { font: fontBase, fill: fillWhite, alignment: alignLeftMid })
    sheet.getRow(row).height = 32
  })
}

function writeLegend(sheet) {
  sheet.mergeCells('A12:E12')
  fillCell(sheet, 'A12', 'Color and lock legend', { font: fontTitle, fill: fillWhite, alignment: alignLeftMid })
  const legend = [
    ['A13', 'Yellow + blue text', fillUser, fontInput, 'Choice and Other feedback on Questions; Reject extras on QuestionDetail. Unlocked.'],
    ['A14', 'Grey + black text', fillGrey, fontBase, 'Machine-owned identity, evidence, choices, recommendation. Locked.'],
    ['A15', 'Formula black', fillWhite, fontBase, 'Status, Cue, choice_id, tamper flag. Locked.'],
    ['A16', 'Amber kind cell', fillAmber, fontBase, 'contradictory_evidence. Still one row, one implicated property.'],
  ]
  for (const [addr, label, fill, font, meaning] of legend) {
    fillCell(sheet, addr, label, { font, fill, alignment: alignCenter })
    const row = addr.slice(1)
    sheet.mergeCells(`B${row}:E${row}`)
    fillCell(sheet, `B${row}`, meaning, { font: fontBase, fill: fillWhite, alignment: alignLeftMid })
  }
}

function writeDoDont(sheet) {
  sheet.mergeCells('A18:B18')
  fillCell(sheet, 'A18', 'Do', {
    font: { name: 'Arial', size: 14, bold: true, color: { argb: 'FF276221' } },
    fill: fillGreen,
    alignment: alignCenter,
  })
  sheet.mergeCells('C18:E18')
  fillCell(sheet, 'C18', "Don't", {
    font: { name: 'Arial', size: 14, bold: true, color: { argb: 'FF990000' } },
    fill: fillRed,
    alignment: alignCenter,
  })
  DOS.forEach((text, index) => {
    const row = 19 + index
    sheet.mergeCells(`A${row}:B${row}`)
    fillCell(sheet, `A${row}`, text, { font: fontBase, fill: fillGreen, alignment: alignLeftMid })
    sheet.mergeCells(`C${row}:E${row}`)
    fillCell(sheet, `C${row}`, DONTS[index], { font: fontBase, fill: fillRed, alignment: alignLeftMid })
    sheet.getRow(row).height = 28
  })
}

export async function addInstructionsSheet(book) {
  const sheet = book.addWorksheet('Instructions', { properties: { tabColor: { argb: 'FF1B365D' } } })
  sheet.views = [{ showGridLines: false }]
  applyColWidths(sheet, { A: 28, B: 36, C: 36, D: 36, E: 36 })
  writeBanner(sheet)
  writeSteps(sheet)
  writeLegend(sheet)
  writeDoDont(sheet)
  applyPageSetup(sheet, { printArea: 'A1:E22' })
  await protectSheet(sheet)
  return sheet
}
