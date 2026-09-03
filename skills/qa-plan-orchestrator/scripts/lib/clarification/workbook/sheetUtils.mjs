import {
  alignLeftTop,
  fillWhite,
  fontBase,
  locked,
  thinBorder,
} from './styles.mjs'

export function fillCell(sheet, addr, value, {
  font = fontBase,
  fill = fillWhite,
  alignment = alignLeftTop,
  protection = locked,
  border = thinBorder,
  numFmt = null,
} = {}) {
  const cell = sheet.getCell(addr)
  cell.value = value
  cell.font = font
  cell.fill = fill
  cell.alignment = alignment
  cell.protection = protection
  cell.border = border
  if (numFmt) cell.numFmt = numFmt
  return cell
}

export function applyColWidths(sheet, widths) {
  for (const [letter, width] of Object.entries(widths)) {
    sheet.getColumn(letter).width = width
  }
}

export function note(cell, text) {
  cell.note = { texts: [{ text }], editAs: 'oneCell' }
}

export async function protectSheet(sheet, { allowFilter = false } = {}) {
  await sheet.protect('', {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatCells: true,
    insertRows: true,
    deleteRows: true,
    insertColumns: true,
    deleteColumns: true,
    autoFilter: allowFilter,
    sort: false,
  })
}

export function freezeAt(sheet, xSplit, ySplit, topLeftCell = 'A1') {
  sheet.views = [{ state: 'frozen', xSplit, ySplit, topLeftCell, activeCell: topLeftCell }]
}

export function applyPageSetup(sheet, { printArea, landscape = true, printTitlesRow } = {}) {
  sheet.pageSetup = {
    paperSize: 3, // tabloid
    orientation: landscape ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    printArea,
    printTitlesRow,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.3,
      footer: 0.3,
    },
  }
}
