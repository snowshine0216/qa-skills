import ExcelJS from 'exceljs'
import { packetDigest } from '../digest.mjs'
import { addInstructionsSheet } from './instructionsSheet.mjs'
import { addSummarySheet } from './summarySheet.mjs'
import { addQuestionsSheet } from './questionsSheet.mjs'
import { addDetailSheet } from './detailSheet.mjs'
import { addChoicesSheet } from './choicesSheet.mjs'
import { addEvidenceSheet } from './evidenceSheet.mjs'
import { addMachineSheet } from './machineSheet.mjs'
import { addChoiceListsSheet } from './choiceListsSheet.mjs'

export async function buildClarificationWorkbook(packet, { digest, originalPath } = {}) {
  const packetSha = digest ?? packetDigest(packet)
  const book = new ExcelJS.Workbook()
  book.creator = 'qa-plan-orchestrator'
  book.title = 'QPO clarification workbook'
  await addInstructionsSheet(book)
  await addSummarySheet(book, packet, packetSha, originalPath ?? 'clarification-workbook.xlsx')
  await addQuestionsSheet(book, packet)
  await addDetailSheet(book, packet)
  await addChoicesSheet(book, packet)
  await addEvidenceSheet(book, packet)
  await addMachineSheet(book, packet, packetSha)
  await addChoiceListsSheet(book, packet)
  return book
}

export async function writeClarificationWorkbookBuffer(packet, options = {}) {
  const book = await buildClarificationWorkbook(packet, options)
  const buffer = await book.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
