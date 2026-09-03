import {
  alignCenter,
  alignLeftMid,
  alignLeftTop,
  fillGrey,
  fillNavy,
  fontBase,
  fontHeader,
  fontMono,
} from './styles.mjs'
import { applyColWidths, fillCell, protectSheet } from './sheetUtils.mjs'

const HEADERS = Object.freeze([
  'question_id', 'index', 'source_kind', 'role', 'locator', 'quote', 'sha256',
])

export async function addEvidenceSheet(book, packet) {
  const sheet = book.addWorksheet('Evidence', { properties: { tabColor: { argb: 'FF0D7377' } } })
  HEADERS.forEach((name, index) => {
    fillCell(sheet, `${String.fromCharCode(65 + index)}1`, name, {
      font: fontHeader, fill: fillNavy, alignment: alignCenter,
    })
  })
  let row = 2
  for (const item of packet.items || []) {
    (item.evidence_refs || []).forEach((ref, index) => {
      fillCell(sheet, `A${row}`, item.question_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
      fillCell(sheet, `B${row}`, index, { font: fontBase, fill: fillGrey, alignment: alignCenter })
      fillCell(sheet, `C${row}`, ref.source_kind, { font: fontBase, fill: fillGrey, alignment: alignCenter })
      fillCell(sheet, `D${row}`, ref.role, { font: fontBase, fill: fillGrey, alignment: alignCenter })
      fillCell(sheet, `E${row}`, ref.locator, { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
      fillCell(sheet, `F${row}`, ref.quote, { font: fontBase, fill: fillGrey, alignment: alignLeftTop })
      fillCell(sheet, `G${row}`, ref.sha256, {
        font: { name: 'Consolas', size: 8, color: { argb: 'FF1A1A1A' } },
        fill: fillGrey,
        alignment: alignLeftMid,
      })
      sheet.getRow(row).height = 48
      row += 1
    })
  }
  applyColWidths(sheet, { A: 16, B: 8, C: 18, D: 22, E: 42, F: 64, G: 74 })
  const last = Math.max(row - 1, 1)
  if (last >= 2) sheet.autoFilter = { from: 'A1', to: `G${last}` }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  await protectSheet(sheet, { allowFilter: true })
  return sheet
}
