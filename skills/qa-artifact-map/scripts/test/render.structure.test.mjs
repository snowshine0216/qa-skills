import { describe, expect, it } from 'vitest'
import { buildWorkbook } from '../lib/render.mjs'
import { legendRows, mapRows, summary } from './renderFixtures.mjs'

describe('buildWorkbook', () => {
  it('produces exactly 3 sheets with the exact required names, in order', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      'Stage Legend',
      'Artifact Map',
      'Run Summary',
    ])
  })

  it('gives the Stage Legend sheet the expected header row', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Stage Legend')
    const header = ws.getRow(1).values.slice(1)
    expect(header).toEqual([
      'Phase',
      'Name',
      'Description',
      'Dedicated Subagent(s)',
      'Artifact Count',
      'Rejected/Halted Count',
    ])
  })

  it('gives the Artifact Map sheet the expected header row', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const header = ws.getRow(1).values.slice(1)
    expect(header).toEqual([
      '#',
      'Phase',
      'Round/Attempt',
      'Artifact File',
      'Type / Description',
      'Status',
      'Agent / Subagent',
      'Prompt / Query Source',
      'Size (bytes)',
      'Last Modified (UTC)',
      'Notes',
    ])
  })

  it('gives the Run Summary sheet a Section/Metric/Value header row', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Run Summary')
    const header = ws.getRow(1).values.slice(1)
    expect(header).toEqual(['Section', 'Metric', 'Value'])
  })

  it('writes Stage Legend counts as plain numbers, never formulas', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Stage Legend')
    const row2 = ws.getRow(2) // phase2
    expect(row2.getCell(5).formula).toBeUndefined() // Artifact Count
    expect(row2.getCell(5).value).toBe(2)
    expect(row2.getCell(6).formula).toBeUndefined() // Rejected/Halted Count
    expect(row2.getCell(6).value).toBe(1)
  })

  it('carries legend row metadata through unchanged', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Stage Legend')
    const row3 = ws.getRow(3) // phase3
    expect(row3.getCell(1).value).toBe('phase3')
    expect(row3.getCell(2).value).toBe('Scenario drafting')
    expect(row3.getCell(3).value).toBe('Drafts scenarios')
    expect(row3.getCell(4).value).toBe('qa-scenario-drafter')
  })

  it('gives the Artifact File column a genuine clickable hyperlink, not just styled text', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const cell = ws.getRow(2).getCell(4) // first mapRow -> phase2/source_family.json
    expect(cell.value).toMatchObject({
      text: 'phase2/source_family.json',
      hyperlink: 'phase2/source_family.json',
    })
  })

  it('gives the Prompt/Query Source column a hyperlink only when promptRef is present', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const withPrompt = ws.getRow(2).getCell(8)
    expect(withPrompt.value).toMatchObject({
      text: 'phase2/source_family.json.prompt.txt',
      hyperlink: 'phase2/source_family.json.prompt.txt',
    })
    const withoutPrompt = ws.getRow(3).getCell(8) // halt_missing.md row, promptRef: ''
    expect(withoutPrompt.value).toBe('')
  })

  it('populates Round/Attempt from parseRound(relPath).round when the filename has a round suffix', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const roundedRow = ws.getRow(4) // phase3/qa_plan_r1.md -> round 1
    expect(roundedRow.getCell(3).value).toBe(1)
  })

  it('leaves Round/Attempt blank when the filename has no round suffix', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const noRoundRow = ws.getRow(2) // phase2/source_family.json -> no _r<N> suffix
    expect(noRoundRow.getCell(3).value).toBe('')
  })

  it('numbers the # column sequentially starting at 1', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    expect(ws.getRow(2).getCell(1).value).toBe(1)
    expect(ws.getRow(6).getCell(1).value).toBe(5)
  })

  it('writes Status, Size, and Last Modified plain values per row', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const row = ws.getRow(2)
    expect(row.getCell(6).value).toBe('final')
    expect(row.getCell(9).value).toBe(1234)
    expect(row.getCell(10).value).toBe('2026-01-01T00:00:00.000Z')
  })

  it('fills a rejected-status row with a red/pink fill', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const rejectedRow = ws.getRow(5) // phase5/review.md.rejected-...
    expect(rejectedRow.getCell(6).value).toBe('rejected')
    expect(rejectedRow.getCell(6).fill).toBeTruthy()
    expect(rejectedRow.getCell(6).fill.fgColor.argb).not.toBe(
      ws.getRow(2).getCell(6).fill?.fgColor?.argb,
    )
  })
})
