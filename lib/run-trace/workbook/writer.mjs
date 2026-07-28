// The thin exceljs writer — the ONLY module on the workbook path that knows
// what a spreadsheet is.
//
// Kept separate from rows.mjs so the row builders stay pure and testable without
// producing a binary, and so swapping the writer (CSV per sheet, a different
// library) never touches a single row rule.
//
// Plan decision 8: `exceljs` is a runtime dependency. The alternative was
// hand-rolling sharedStrings/styles on the `jszip` this repo already carries —
// about 150 lines of someone else's solved problem that we would then own,
// including the parts that decide whether Excel opens the file or offers to
// repair it.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import ExcelJS from 'exceljs'

/**
 * I/O: write one workbook to `path`. Returns the path.
 *
 * `created` is a PARAMETER rather than a clock read, for the same reason
 * `generatedAt` is one in the reducer: exceljs stamps the workbook's metadata
 * with it, so reading the clock here would make two exports of identical records
 * differ on disk and destroy the property the determinism test asserts.
 */
export async function writeWorkbookFile(workbook, path, { created = null } = {}) {
  const book = new ExcelJS.Workbook()
  if (created) {
    book.created = new Date(created)
    book.modified = new Date(created)
  }

  for (const sheet of workbook.sheets) {
    const worksheet = book.addWorksheet(sheet.name)
    worksheet.addRow(sheet.columns)
    worksheet.getRow(1).font = { bold: true }
    // Freezing the header is the one piece of presentation worth having: these
    // sheets are dozens of columns wide and read by scrolling.
    worksheet.views = [{ state: 'frozen', ySplit: 1 }]
    for (const row of sheet.rows) worksheet.addRow(row)
  }

  mkdirSync(dirname(path), { recursive: true })
  await book.xlsx.writeFile(path)
  return path
}
