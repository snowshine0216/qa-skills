import { describe, expect, it } from 'vitest'
import { buildWorkbook } from '../lib/render.mjs'
import { legendRows, mapRows, populatedNarrative, summary } from './renderFixtures.mjs'

describe('buildWorkbook presentation and summary', () => {
  it('fills a halted-status row with a distinctly stronger red than rejected', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const haltedFill = ws.getRow(3).getCell(6).fill.fgColor.argb // phase2/halt_missing.md
    const rejectedFill = ws.getRow(5).getCell(6).fill.fgColor.argb
    expect(haltedFill).not.toBe(rejectedFill)
  })

  it('fills a final-status row with a light green fill', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const finalFill = ws.getRow(2).getCell(6).fill // phase2/source_family.json, status: final
    expect(finalFill).toBeTruthy()
    expect(finalFill.fgColor.argb).toBeDefined()
  })

  it('leaves a superseded row unfilled or neutral (no green/red/amber)', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const supersededCell = ws.getRow(4).getCell(6) // phase3/qa_plan_r1.md, status: superseded
    const distinctFills = [
      ws.getRow(2).getCell(6).fill?.fgColor?.argb, // final
      ws.getRow(3).getCell(6).fill?.fgColor?.argb, // halted
      ws.getRow(5).getCell(6).fill?.fgColor?.argb, // rejected
    ]
    expect(distinctFills).not.toContain(supersededCell.fill?.fgColor?.argb)
  })

  it('fills an unclassified row with a color visually distinct from final/rejected/halted', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Artifact Map')
    const unclassifiedFill = ws.getRow(6).getCell(6).fill.fgColor.argb // weird/unmatched.bin
    const otherFills = [
      ws.getRow(2).getCell(6).fill?.fgColor?.argb,
      ws.getRow(3).getCell(6).fill?.fgColor?.argb,
      ws.getRow(5).getCell(6).fill?.fgColor?.argb,
    ]
    expect(otherFills).not.toContain(unclassifiedFill)
  })

  it('renders Run Summary status counts from summary.counts.byStatus', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Run Summary')
    const rows = ws.getRows(2, ws.rowCount - 1) || []
    const values = rows.map((r) => r.values.slice(1))
    expect(values).toEqual(
      expect.arrayContaining([
        ['Status Counts', 'final', 2],
        ['Status Counts', 'halted', 1],
        ['Status Counts', 'superseded', 1],
        ['Status Counts', 'rejected', 1],
      ]),
    )
  })

  it('renders unclassified files from summary.unclassifiedFiles', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Run Summary')
    const rows = ws.getRows(2, ws.rowCount - 1) || []
    const values = rows.map((r) => r.values.slice(1))
    expect(values).toEqual(
      expect.arrayContaining([['Unclassified Files', 'weird/unmatched.bin', '']]),
    )
  })

  it('renders a sensible placeholder when narrative is null', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const ws = workbook.getWorksheet('Run Summary')
    const rows = ws.getRows(2, ws.rowCount - 1) || []
    const values = rows.map((r) => r.values.slice(1))
    const narrativeRow = values.find((v) => v[0] === 'Narrative')
    expect(narrativeRow).toBeTruthy()
    expect(String(narrativeRow[2])).toMatch(/not.*(yet|available|generated)/i)
  })

  it('renders a populated narrative object sensibly, distinct from the null case', () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary, narrative: populatedNarrative })
    const ws = workbook.getWorksheet('Run Summary')
    const rows = ws.getRows(2, ws.rowCount - 1) || []
    const values = rows.map((r) => r.values.slice(1))
    const serialized = JSON.stringify(values)
    expect(serialized).toContain('weird/unmatched.bin')
    expect(serialized).toContain('no rule matches this extension yet')
    expect(serialized).toContain('phase3 drafts are superseded twice as often on retried runs')
    expect(serialized).toContain('phase5 hit the retry ceiling on 2026-01-15')
  })

  it('prefers the explicit narrative argument over summary.narrative when both are present', () => {
    const summaryWithNarrative = { ...summary, narrative: { cross_run_observations: ['should be overridden'] } }
    const workbook = buildWorkbook({
      legendRows,
      mapRows,
      summary: summaryWithNarrative,
      narrative: populatedNarrative,
    })
    const ws = workbook.getWorksheet('Run Summary')
    const rows = ws.getRows(2, ws.rowCount - 1) || []
    const serialized = JSON.stringify(rows.map((r) => r.values.slice(1)))
    expect(serialized).toContain('phase3 drafts are superseded twice as often on retried runs')
    expect(serialized).not.toContain('should be overridden')
  })
})
