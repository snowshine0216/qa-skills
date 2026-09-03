import { fontBase, fontMuted } from './styles.mjs'
import { protectSheet } from './sheetUtils.mjs'

function columnLetter(index) {
  let n = index
  let letter = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    letter = String.fromCharCode(65 + rem) + letter
    n = Math.floor((n - 1) / 26)
  }
  return letter
}

export async function addChoiceListsSheet(book, packet) {
  const sheet = book.addWorksheet('_ChoiceLists', {
    properties: { tabColor: { argb: 'FF666666' } },
    state: 'hidden',
  })
  ;(packet.items || []).forEach((item, index) => {
    const col = index + 1
    const letter = columnLetter(col)
    const header = sheet.getCell(1, col)
    header.value = item.question_id
    header.font = fontMuted
    const labels = (item.choices || []).map((choice) => choice.label)
    labels.forEach((label, rowIndex) => {
      const cell = sheet.getCell(rowIndex + 2, col)
      cell.value = label
      cell.font = fontBase
    })
    const last = 1 + labels.length
    book.definedNames.add(`list_${item.question_id}`, `'_ChoiceLists'!$${letter}$2:$${letter}$${last}`)
    sheet.getColumn(col).width = 42
  })
  await protectSheet(sheet)
  return sheet
}
