// The generator half of qa-browser-test's stage legend.
//
// The legend exists because the run-trace dashboard labels a phase row by its
// stage id when the skill registers no notes, which is honest but says nothing:
// `repro_report` renders `not_run` with no stated reason, while
// qa-plan-orchestrator's phase4c renders one. These tests pin the property that
// makes the notes trustworthy — the pipeline, not the notes table, decides which
// stages exist, and drift in EITHER direction is a hard failure rather than a
// silently missing row.
import { describe, it, expect } from 'vitest'
import { TRACE_PIPELINE, POST_COMPLETION_STAGES } from '../../lib/run-context/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES } from '../../lib/docs/stageLegendNotes.mjs'
import { buildStageLegendRows, renderStageLegendBlock, LEGEND_START, LEGEND_END } from '../../lib/docs/stageLegend.mjs'

const STAGES = TRACE_PIPELINE.map((entry) => entry.stage)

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

  it('carries the post_completion flag from the pipeline, not from the notes', () => {
    const flagged = buildStageLegendRows().filter((row) => row.post_completion).map((row) => row.stage)
    expect(flagged).toEqual([...POST_COMPLETION_STAGES])
  })

  // The dashboard renders the NOTE and nothing else beside a `not_run` row, so a
  // post-completion stage whose note does not explain itself leaves exactly the
  // gap this legend was authored to close.
  it('states in each post-completion note that the stage runs after final_report', () => {
    const byStage = new Map(buildStageLegendRows().map((row) => [row.stage, row.note]))
    for (const stage of POST_COMPLETION_STAGES) {
      expect(byStage.get(stage), `${stage} note`).toMatch(/final_report/)
    }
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
  it('is deterministic — the doc can be regenerated and diffed', () => {
    expect(renderStageLegendBlock()).toBe(renderStageLegendBlock())
  })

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

  // A note containing a pipe would silently split into an extra column and shift
  // every later cell — a legend that renders as garbage is worse than none.
  it('escapes a pipe in a note rather than breaking the table', () => {
    const notes = { ...STAGE_LEGEND_NOTES, init: { label: 'S1', note: 'a | b' } }
    const initRow = renderStageLegendBlock(notes).split('\n').find((line) => line.startsWith('| `init`'))
    // Split on UNESCAPED pipes only — that is what a markdown renderer counts as
    // a cell boundary, and it is the whole point of the escape.
    expect(initRow.split(/(?<!\\)\|/)).toHaveLength(6)
    expect(initRow).toContain('a \\| b')
  })
})
