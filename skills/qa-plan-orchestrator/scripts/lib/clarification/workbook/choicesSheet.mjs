import { canonicalJson } from '../identity.mjs'
import {
  alignCenter,
  alignLeftMid,
  alignLeftTop,
  fillGrey,
  fillNavy,
  fontBase,
  fontHeader,
  fontMono,
  fontMuted,
} from './styles.mjs'
import { applyColWidths, fillCell, protectSheet } from './sheetUtils.mjs'

const HEADERS = Object.freeze([
  'question_id', 'choice_id', 'label', 'closing_value', 'impact', 'impact_note', 'lookup_key',
])

export async function addChoicesSheet(book, packet) {
  const sheet = book.addWorksheet('Choices', { properties: { tabColor: { argb: 'FF7030A0' } } })
  HEADERS.forEach((name, index) => {
    fillCell(sheet, `${String.fromCharCode(65 + index)}1`, name, {
      font: fontHeader, fill: fillNavy, alignment: alignCenter,
    })
  })
  let row = 2
  for (const item of packet.items || []) {
    for (const choice of item.choices || []) {
      fillCell(sheet, `A${row}`, item.question_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
      fillCell(sheet, `B${row}`, choice.choice_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
      fillCell(sheet, `C${row}`, choice.label, { font: fontBase, fill: fillGrey, alignment: alignLeftMid })
      fillCell(sheet, `D${row}`, canonicalJson(choice.closing_value), {
        font: { name: 'Consolas', size: 8, color: { argb: 'FF1A1A1A' } },
        fill: fillGrey,
        alignment: alignLeftTop,
      })
      fillCell(sheet, `E${row}`, choice.impact ?? '', { font: fontBase, fill: fillGrey, alignment: alignCenter })
      fillCell(sheet, `F${row}`, choice.impact_note, { font: fontMuted, fill: fillGrey, alignment: alignLeftTop })
      fillCell(sheet, `G${row}`, `${item.question_id}|${choice.label}`, {
        font: { name: 'Consolas', size: 8, color: { argb: 'FF1A1A1A' } },
        fill: fillGrey,
        alignment: alignLeftMid,
      })
      sheet.getRow(row).height = 36
      row += 1
    }
  }
  applyColWidths(sheet, { A: 16, B: 16, C: 48, D: 42, E: 16, F: 48, G: 42 })
  const last = Math.max(row - 1, 1)
  if (last >= 2) sheet.autoFilter = { from: 'A1', to: `G${last}` }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  await protectSheet(sheet, { allowFilter: true })
  return sheet
}
