import { SCHEMA_VERSION } from '../schema.mjs'
import {
  alignCenter,
  alignLeftMid,
  fillAmber,
  fillBanner,
  fillGrey,
  fillNavy,
  fillTeal,
  fillWhite,
  fontBanner,
  fontBase,
  fontHeader,
  fontLabel,
  fontMono,
  fontMuted,
  fontTitle,
} from './styles.mjs'
import { applyColWidths, applyPageSetup, fillCell, protectSheet } from './sheetUtils.mjs'

function writeMeta(sheet, packet, digest, originalPath) {
  fillCell(sheet, 'A3', 'Packet', { font: fontHeader, fill: fillNavy, alignment: alignCenter })
  fillCell(sheet, 'B3', 'Value', { font: fontHeader, fill: fillNavy, alignment: alignCenter })
  sheet.mergeCells('C3:F3')
  fillCell(sheet, 'C3', 'Notes', { font: fontHeader, fill: fillNavy, alignment: alignCenter })
  const meta = [
    ['schema_version', SCHEMA_VERSION, 'Packet contract. Not a sidecar version.'],
    ['feature_id', packet.feature_id, 'Run feature key.'],
    ['asked_at', packet.asked_at, 'UTC ISO-8601, machine-set at emit.'],
    ['item_count', (packet.items || []).length, 'Asked blocking items only.'],
    ['exchange', 'workbook (≥2 items)', 'Zero proceeds; one may be inline; two or more use this file.'],
    ['packet_sha256', digest, 'Question-side canonical digest. Ingest refuses a mismatch.'],
    ['original_path', originalPath, 'Resume must read this original file.'],
  ]
  meta.forEach(([label, value, note], index) => {
    const row = 4 + index
    fillCell(sheet, `A${row}`, label, { font: fontLabel, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `B${row}`, value, {
      font: label === 'packet_sha256' ? fontMono : fontBase,
      fill: fillGrey,
      alignment: alignLeftMid,
    })
    sheet.mergeCells(`C${row}:F${row}`)
    fillCell(sheet, `C${row}`, note, { font: fontMuted, fill: fillWhite, alignment: alignLeftMid })
  })
}

function writeCounts(sheet) {
  sheet.mergeCells('A12:F12')
  fillCell(sheet, 'A12', 'Counts (formulas over Questions!G status and L tamper)', {
    font: fontTitle, fill: fillWhite, alignment: alignLeftMid,
  })
  const headers = ['accepted', 'vacated', 'open', 'unknown', 'rejected_question', 'invalid', 'stale', 'tampered_rows']
  headers.forEach((name, index) => {
    const col = String.fromCharCode(65 + index)
    fillCell(sheet, `${col}13`, name, { font: fontHeader, fill: fillNavy, alignment: alignCenter })
    const formula = name === 'tampered_rows'
      ? { formula: 'COUNTIF(Questions!L:L,"TAMPERED")' }
      : { formula: `COUNTIF(Questions!G:G,"${name}")` }
    fillCell(sheet, `${col}14`, formula, {
      font: { name: 'Arial', size: 18, bold: true, color: { argb: 'FF1B365D' } },
      fill: fillTeal,
      alignment: alignCenter,
    })
  })
  sheet.getRow(14).height = 32
}

function writeClosurePreview(sheet) {
  fillCell(sheet, 'A16', 'Closure preview', { font: fontHeader, fill: fillAmber, alignment: alignCenter })
  sheet.mergeCells('B16:F16')
  fillCell(sheet, 'B16', 'HALT unless every item is accepted or vacated and no row is tampered', {
    font: fontMuted, fill: fillWhite, alignment: alignLeftMid,
  })
  sheet.mergeCells('A17:F17')
  fillCell(sheet, 'A17', {
    formula: 'IF(AND(A14+B14=COUNTA(Questions!A2:A20),C14+D14+E14+F14+G14=0,H14=0),"READY_FOR_INGEST","HALT")',
  }, {
    font: { name: 'Arial', size: 20, bold: true, color: { argb: 'FFFFFFFF' } },
    fill: fillBanner,
    alignment: alignCenter,
  })
  sheet.getRow(17).height = 36
}

export async function addSummarySheet(book, packet, digest, originalPath) {
  const sheet = book.addWorksheet('Summary', { properties: { tabColor: { argb: 'FF276221' } } })
  sheet.views = [{ showGridLines: false, state: 'frozen', ySplit: 2 }]
  applyColWidths(sheet, { A: 28, B: 42, C: 22, D: 16, E: 18, F: 42 })
  sheet.mergeCells('A1:F1')
  fillCell(sheet, 'A1', 'Clarification packet summary — closure preview', {
    font: fontBanner, fill: fillNavy, alignment: alignCenter,
  })
  sheet.getRow(1).height = 28
  writeMeta(sheet, packet, digest, originalPath)
  writeCounts(sheet)
  writeClosurePreview(sheet)
  applyPageSetup(sheet, { printArea: 'A1:F18' })
  await protectSheet(sheet)
  return sheet
}
