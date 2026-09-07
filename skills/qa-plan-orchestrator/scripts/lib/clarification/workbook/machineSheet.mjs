import { SCHEMA_VERSION, USER_OWNED_KEYS } from '../schema.mjs'
import { canonicalJson } from '../identity.mjs'
import { rowFingerprint } from '../digest.mjs'
import {
  alignCenter,
  alignLeftMid,
  alignLeftTop,
  fillGrey,
  fillNavy,
  fillWhite,
  fontBase,
  fontHeader,
  fontLabel,
  fontMono,
  fontMuted,
} from './styles.mjs'
import { applyColWidths, fillCell, protectSheet } from './sheetUtils.mjs'

const ROW_HEADERS = Object.freeze([
  'question_id', 'claim_key', 'implicated_property', 'kind', 'priority',
  'row_fingerprint', 'canonical_item_json',
])

function questionSideItem(item) {
  const copy = { ...item }
  for (const key of USER_OWNED_KEYS) delete copy[key]
  delete copy.status
  return copy
}

function writeMachineMeta(sheet, packet, digest) {
  fillCell(sheet, 'A1', 'Machine-owned packet projection', {
    font: fontHeader, fill: fillNavy, alignment: alignCenter,
  })
  fillCell(sheet, 'B1', 'Value', { font: fontHeader, fill: fillNavy, alignment: alignCenter })
  fillCell(sheet, 'C1', 'Notes', { font: fontHeader, fill: fillNavy, alignment: alignCenter })
  const meta = [
    ['schema_version', SCHEMA_VERSION, null],
    ['feature_id', packet.feature_id, null],
    ['asked_at', packet.asked_at, null],
    ['packet_sha256', digest, 'Question-side only. User envelope is not in this digest.'],
    ['ingest_reads', 'Questions Choice + Other feedback (column O) plus QuestionDetail extras; identity from column K', null],
    ['protection', 'Sheet protection is UX. Digest mismatch is the fail-closed handle.', null],
  ]
  meta.forEach(([label, value, note], index) => {
    const row = 2 + index
    fillCell(sheet, `A${row}`, label, { font: fontLabel, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `B${row}`, value, {
      font: label === 'packet_sha256' ? fontMono : fontBase,
      fill: fillGrey,
      alignment: alignLeftMid,
    })
    if (note) fillCell(sheet, `C${row}`, note, { font: fontMuted, fill: fillWhite, alignment: alignLeftMid })
  })
}

function writeMachineItems(sheet, items) {
  ROW_HEADERS.forEach((name, index) => {
    fillCell(sheet, `${String.fromCharCode(65 + index)}9`, name, {
      font: fontHeader, fill: fillNavy, alignment: alignCenter,
    })
  })
  items.forEach((item, index) => {
    const row = 10 + index
    fillCell(sheet, `A${row}`, item.question_id, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `B${row}`, item.claim_key, { font: fontMono, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `C${row}`, item.implicated_property, { font: fontBase, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `D${row}`, item.kind, { font: fontBase, fill: fillGrey, alignment: alignLeftMid })
    fillCell(sheet, `E${row}`, item.priority, { font: fontBase, fill: fillGrey, alignment: alignCenter })
    fillCell(sheet, `F${row}`, rowFingerprint(item), {
      font: { name: 'Consolas', size: 8, color: { argb: 'FF1A1A1A' } },
      fill: fillGrey,
      alignment: alignLeftMid,
    })
    fillCell(sheet, `G${row}`, canonicalJson(questionSideItem(item)), {
      font: { name: 'Consolas', size: 8, color: { argb: 'FF1A1A1A' } },
      fill: fillGrey,
      alignment: alignLeftTop,
    })
    sheet.getRow(row).height = 48
  })
}

export async function addMachineSheet(book, packet, digest) {
  const sheet = book.addWorksheet('_Machine', { properties: { tabColor: { argb: 'FF666666' } } })
  applyColWidths(sheet, { A: 28, B: 80, C: 24 })
  writeMachineMeta(sheet, packet, digest)
  writeMachineItems(sheet, packet.items || [])
  applyColWidths(sheet, { A: 16, B: 16, C: 22, D: 24, E: 10, F: 74, G: 80 })
  sheet.views = [{ state: 'frozen', ySplit: 9 }]
  await protectSheet(sheet)
  return sheet
}
