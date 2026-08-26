// The generator half of qa-wdio-author's stage legend.
//
// TRACE_PIPELINE, not the notes table, decides which stages exist. Drift in
// either direction is a hard failure rather than a silently missing dashboard row.
import { describe, it, expect } from 'vitest'
import { GENERIC_V2_PIPELINE } from '../../lib/pipeline/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES } from '../../lib/docs/stageLegendNotes.mjs'
import { buildStageLegendRows, renderStageLegendBlock, LEGEND_START, LEGEND_END } from '../../lib/docs/stageLegend.mjs'

const STAGES = GENERIC_V2_PIPELINE.map((entry) => entry.stage)

describe('buildStageLegendRows', () => {
  it('returns one row per TRACE_PIPELINE stage, in pipeline order', () => {
    expect(buildStageLegendRows().map((row) => row.stage)).toEqual(STAGES)
  })

  it('gives every stage a non-empty label and note', () => {
    for (const row of buildStageLegendRows()) {
      expect(row.label, `${row.stage} label`).toMatch(/\S/)
      expect(row.note, `${row.stage} note`).toMatch(/\S/)
    }
  })

  it('never flags a row as post_completion', () => {
    expect(buildStageLegendRows().filter((row) => row.post_completion).map((row) => row.stage)).toEqual([])
  })

  it('throws, naming the stage, when a stage has no note', () => {
    const { init: _dropped, ...withoutInit } = STAGE_LEGEND_NOTES
    expect(() => buildStageLegendRows(withoutInit)).toThrow(/init/)
  })

  it('throws, naming the ghost, when a note documents a stage the pipeline does not run', () => {
    const withGhost = { ...STAGE_LEGEND_NOTES, stage_that_never_was: { label: 'X', note: 'ghost' } }
    expect(() => buildStageLegendRows(withGhost)).toThrow(/stage_that_never_was/)
  })
})

describe('renderStageLegendBlock', () => {
  it('delimits itself with markers so the committed doc can carry prose around it', () => {
    const block = renderStageLegendBlock()
    expect(block.startsWith(LEGEND_START)).toBe(true)
    expect(block.trimEnd().endsWith(LEGEND_END)).toBe(true)
  })

  it('renders one table row per stage, in pipeline order', () => {
    const rows = renderStageLegendBlock()
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => line.split('|')[1].trim().replaceAll('`', ''))
    expect(rows).toEqual(STAGES)
  })

  it('escapes a pipe in a note rather than breaking the table', () => {
    const notes = { ...STAGE_LEGEND_NOTES, init: { label: 'A1', note: 'a | b' } }
    const initRow = renderStageLegendBlock(notes).split('\n').find((line) => line.startsWith('| `init`'))
    expect(initRow.split(/(?<!\\)\|/)).toHaveLength(6)
    expect(initRow).toContain('a \\| b')
  })
})
