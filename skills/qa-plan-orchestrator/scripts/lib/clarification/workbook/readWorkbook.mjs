import ExcelJS from 'exceljs'
import { SCHEMA_VERSION } from '../schema.mjs'
import { emittedRowFingerprint, liveRowFingerprint } from '../digest.mjs'
import { choiceIdFromLabel } from '../ingestApply.mjs'
import { clarificationIngestError, INGEST_CODES } from '../errors.mjs'

function cellText(cell) {
  const value = cell?.value
  if (value == null || value === '') return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  if (typeof value === 'object' && value.richText) {
    return value.richText.map((part) => part.text).join('')
  }
  if (typeof value === 'object' && value.text) return String(value.text)
  if (typeof value === 'object' && value.result != null) return String(value.result)
  return null
}

function parseMaybeJson(text) {
  if (text == null || text === '') return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function machineValue(sheet, label) {
  if (!sheet) return null
  for (let row = 1; row <= 8; row += 1) {
    if (cellText(sheet.getCell(`A${row}`)) === label) return cellText(sheet.getCell(`B${row}`))
  }
  return null
}

function lastDataRow(sheet) {
  const count = Number(sheet?.actualRowCount || sheet?.rowCount || 0)
  return Math.min(Math.max(count, 2) + 8, 256)
}

function questionRows(sheet) {
  const rows = []
  if (!sheet) return rows
  const last = lastDataRow(sheet)
  for (let row = 2; row <= last; row += 1) {
    const questionId = cellText(sheet.getCell(`K${row}`))
    const choice = cellText(sheet.getCell(`F${row}`))
    const kind = cellText(sheet.getCell(`B${row}`))
    const property = cellText(sheet.getCell(`C${row}`))
    const questionText = cellText(sheet.getCell(`D${row}`))
    const emitted = cellText(sheet.getCell(`N${row}`))
    const otherFeedback = cellText(sheet.getCell(`O${row}`))
    if (!questionId && !choice && !questionText && !property) continue
    rows.push({
      row,
      question_id: questionId,
      kind,
      property,
      question_text: questionText,
      choice_label: choice,
      emitted_fingerprint: emitted,
      other_feedback: otherFeedback,
    })
  }
  return rows
}

function detailByQuestionId(sheet) {
  const extras = new Map()
  if (!sheet) return extras
  const last = lastDataRow(sheet)
  for (let row = 2; row <= last; row += 1) {
    const questionId = cellText(sheet.getCell(`A${row}`))
    if (!questionId) continue
    extras.set(questionId, {
      other_payload: parseMaybeJson(cellText(sheet.getCell(`K${row}`))),
      reject_reason_kind: cellText(sheet.getCell(`L${row}`)),
      split_coordinates: parseMaybeJson(cellText(sheet.getCell(`M${row}`))),
      correction_hint: cellText(sheet.getCell(`N${row}`)),
    })
  }
  return extras
}

export function workbookAnswersFromRows(rows, extras, packetItems) {
  const known = new Map((packetItems || []).map((item) => [item.question_id, item]))
  const seen = new Set()
  const answers = []
  for (const row of rows) {
    if (!row.question_id || !known.has(row.question_id) || seen.has(row.question_id)) {
      if (row.choice_label) {
        throw clarificationIngestError(
          INGEST_CODES.EXTRA_ROW_WITH_CHOICE,
          `extra Questions row ${row.row} has a Choice but is not an asked question_id`,
        )
      }
      continue
    }
    seen.add(row.question_id)
    const item = known.get(row.question_id)
    const extra = extras.get(row.question_id) || {}
    const otherFeedback = typeof row.other_feedback === 'string'
      ? row.other_feedback.trim()
      : row.other_feedback
    const otherPayload = otherFeedback != null && otherFeedback !== ''
      ? parseMaybeJson(otherFeedback)
      : extra.other_payload
    answers.push({
      question_id: row.question_id,
      selected_choice_id: choiceIdFromLabel(item, row.choice_label),
      ...extra,
      other_payload: otherPayload,
    })
  }
  return answers
}

export function detectWorkbookTamper(rows, packetItems) {
  const byId = new Map((rows || []).map((row) => [row.question_id, row]))
  return (packetItems || []).some((item) => {
    const row = byId.get(item.question_id)
    if (!row) return false
    const live = liveRowFingerprint({
      question_id: row.question_id,
      implicated_property: row.property,
      question_text: row.question_text,
    })
    const emitted = emittedRowFingerprint(item)
    return row.question_text !== item.question_text
      || row.property !== item.implicated_property
      || row.kind !== item.kind
      || (row.emitted_fingerprint && row.emitted_fingerprint !== emitted)
      || live !== emitted
  })
}

export async function readClarificationWorkbook(path) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  const machine = book.getWorksheet('_Machine')
  const questions = book.getWorksheet('Questions')
  const detail = book.getWorksheet('QuestionDetail')
  return {
    schema_version: machineValue(machine, 'schema_version'),
    packet_sha256: machineValue(machine, 'packet_sha256'),
    rows: questionRows(questions),
    extras: detailByQuestionId(detail),
  }
}

export function assertWorkbookIdentity(workbook, { outstandingSha, packetDigestValue }) {
  if (workbook.schema_version !== SCHEMA_VERSION) {
    throw clarificationIngestError(
      INGEST_CODES.SCHEMA_MISMATCH,
      `workbook schema_version ${workbook.schema_version} is not ${SCHEMA_VERSION}`,
    )
  }
  if (!workbook.packet_sha256) {
    throw clarificationIngestError(INGEST_CODES.MISSING_PACKET_SHA256, 'workbook _Machine packet_sha256 is missing')
  }
  if (workbook.packet_sha256 !== outstandingSha) {
    throw clarificationIngestError(
      INGEST_CODES.WRONG_ROUND,
      'workbook packet_sha256 does not match the outstanding round',
    )
  }
  if (workbook.packet_sha256 !== packetDigestValue) {
    throw clarificationIngestError(
      INGEST_CODES.DIGEST_MISMATCH,
      'workbook packet_sha256 does not match the stored packet digest',
    )
  }
}
