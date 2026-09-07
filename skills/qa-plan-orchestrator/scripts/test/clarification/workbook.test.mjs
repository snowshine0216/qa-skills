import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { packetDigest } from '../../lib/clarification/digest.mjs'
import { emitClarificationRound } from '../../lib/clarification/emitRound.mjs'
import { overlaySpine, proposal } from './fixtures.mjs'

const temps = []

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-xlsx-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

function twoItemPacket() {
  return buildClarificationPacket({
    featureId: 'WIDGET-1',
    askedAt: '2026-09-02T12:00:00Z',
    proposals: [proposal({ proposed_closing_values: [] })],
    spine: overlaySpine(['compose', 'consume']),
    featureType: 'enhancement',
    legacyReference: null,
  }).packet
}

describe('clarification workbook projection', () => {
  it('writes the look-alike sheets, Questions headers, freeze, and packet_sha256', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const result = await emitClarificationRound({ runDir: dir, packet })
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(result.workbook_path)
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual([
      'Instructions',
      'Summary',
      'Questions',
      'QuestionDetail',
      'Choices',
      'Evidence',
      '_Machine',
      '_ChoiceLists',
    ])
    const questions = book.getWorksheet('Questions')
    const headers = [...Array(8)].map((_, index) => questions.getCell(1, index + 1).value)
    expect(headers).toEqual(['#', 'Kind', 'Property', 'Question', 'Why this blocks', 'Choice', 'Status', 'Cue'])
    expect(questions.views?.[0]).toMatchObject({ state: 'frozen', xSplit: 5, ySplit: 1 })
    const choice = questions.getCell('F2')
    expect(choice.fill?.fgColor?.argb).toMatch(/FFF2CC$/)
    expect(choice.font?.color?.argb).toMatch(/0000FF$/)
    expect(choice.protection?.locked).toBe(false)
    const kindRow = packet.items.findIndex((item) => item.kind === 'contradictory_evidence')
    if (kindRow >= 0) {
      expect(questions.getCell(`B${kindRow + 2}`).fill?.fgColor?.argb).toMatch(/FCE5CD$/)
    }
    const machine = book.getWorksheet('_Machine')
    expect(machine.getCell('A5').value).toBe('packet_sha256')
    expect(machine.getCell('B5').value).toBe(packetDigest(packet))
    expect(book.getWorksheet('_ChoiceLists').state).not.toBe('hidden')
    expect(book.getWorksheet('_ChoiceLists').state).not.toBe('veryHidden')
    expect(questions.getColumn('A').width).toBeGreaterThanOrEqual(6)
    expect(questions.getColumn('D').width).toBeGreaterThanOrEqual(40)
    expect(questions.getColumn('F').width).toBeGreaterThanOrEqual(20)
    expect(questions.getCell(1, 15).value).toBe('Other feedback')
    const other = questions.getCell('O2')
    expect(other.fill?.fgColor?.argb).toMatch(/FFF2CC$/)
    expect(other.font?.color?.argb).toMatch(/0000FF$/)
    expect(other.protection?.locked).toBe(false)
    expect(questions.getColumn('O').hidden).not.toBe(true)
    for (const letter of ['I', 'J', 'K', 'L', 'M', 'N']) {
      expect(questions.getColumn(letter).hidden).toBe(true)
    }
    const statusFormula = questions.getCell('G2').value?.formula || questions.getCell('G2').value
    expect(statusFormula).toContain('TRIM(O2)')
    expect(statusFormula).toContain('TRIM(QuestionDetail!K2)')
  })

  it('tells the operator to type Other feedback on Questions', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const result = await emitClarificationRound({ runDir: dir, packet })
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(result.workbook_path)
    const texts = []
    book.getWorksheet('Instructions').eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'string') texts.push(cell.value)
      })
    })
    const copy = texts.join('\n')
    expect(copy).not.toMatch(/unconstrained expected sentences/)
    expect(copy).toMatch(/Other feedback/)
  })

  it('emits one workbook-scoped list_<question_id> named range per question', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const result = await emitClarificationRound({ runDir: dir, packet })
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(result.workbook_path)
    const names = new Map((book.definedNames.model || []).map((entry) => [entry.name, entry.ranges]))
    for (const [index, item] of (packet.items || []).entries()) {
      const letter = String.fromCharCode(65 + index)
      const last = 1 + (item.choices || []).length
      expect(names.get(`list_${item.question_id}`)).toEqual([`'_ChoiceLists'!$${letter}$2:$${letter}$${last}`])
    }
  })

  it('prints visible sheets landscape, fit-to-width, with print areas', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const result = await emitClarificationRound({ runDir: dir, packet })
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(result.workbook_path)
    const last = 1 + packet.items.length
    for (const name of ['Questions', 'Instructions', 'Summary', 'QuestionDetail']) {
      const setup = book.getWorksheet(name).pageSetup
      expect(setup.orientation).toBe('landscape')
      expect(setup.fitToPage).toBe(true)
      expect(setup.fitToWidth).toBe(1)
    }
    expect(book.getWorksheet('Questions').pageSetup.printArea).toBe(`A1:H${last}&&O1:O${last}`)
    expect(book.getWorksheet('Instructions').pageSetup.printArea).toBe('A1:E22')
    expect(book.getWorksheet('Summary').pageSetup.printArea).toBe('A1:F18')
  })
})
