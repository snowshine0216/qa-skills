// S10 finding #9. The Phase-Loop Truth Table in the workflow HTML was
// hand-maintained and had drifted: it documented 11 of the 14 PHASE_ORDER
// phases, silently omitting phase_1_evidence_gathering,
// phase_2_artifact_index and phase_7_finalization. (The plan described this
// finding as "16 stages vs 14"; that claim is about the dashboard mockup. The
// real doc never carried a stage count at all — it was missing rows.)
//
// The fix is generation, not another hand-edit: the rows come from
// PHASE_ORDER, so adding a phase to the pipeline without documenting it is a
// test failure rather than an unnoticed omission.
import { describe, it, expect } from 'vitest'
import { PHASE_ORDER, PHASE_ORDER_SIMPLIFIED } from '../../lib/workflowState/phaseOrder.mjs'
import {
  PHASE_LEGEND_NOTES,
  buildPhaseLegendRows,
  renderPhaseLegendBlock,
} from '../../lib/docs/phaseLegend.mjs'

describe('buildPhaseLegendRows', () => {
  it('emits exactly one row per PHASE_ORDER entry, in PHASE_ORDER sequence', () => {
    expect(buildPhaseLegendRows().map((row) => row.phase)).toEqual([...PHASE_ORDER])
  })

  it('gives every row a non-empty label and note', () => {
    for (const row of buildPhaseLegendRows()) {
      expect(row.label, `label for ${row.phase}`).toMatch(/\S/)
      expect(row.note, `note for ${row.phase}`).toMatch(/\S/)
    }
  })

  it('refuses to render when a PHASE_ORDER phase has no legend note', () => {
    const withoutPhase7 = Object.fromEntries(
      Object.entries(PHASE_LEGEND_NOTES).filter(([phase]) => phase !== 'phase_7_finalization'),
    )
    expect(() => buildPhaseLegendRows(withoutPhase7)).toThrow(/phase_7_finalization/)
  })

  it('refuses to render when a legend note names a phase that is not in either order', () => {
    const withGhost = { ...PHASE_LEGEND_NOTES, phase_9_imaginary: { label: 'P9', note: 'ghost' } }
    expect(() => buildPhaseLegendRows(withGhost)).toThrow(/phase_9_imaginary/)
  })

  it('emits the simplified sequence when given PHASE_ORDER_SIMPLIFIED', () => {
    expect(buildPhaseLegendRows(PHASE_LEGEND_NOTES, PHASE_ORDER_SIMPLIFIED).map((row) => row.phase))
      .toEqual([...PHASE_ORDER_SIMPLIFIED])
  })

  it('keeps v5 notes for the four Dynamic-template-v5 gates', () => {
    for (const gate of ['phase_v5_analyze', 'phase_v5_draft', 'phase_v5_review', 'phase_v5_refactor']) {
      expect(PHASE_LEGEND_NOTES[gate]?.label, `label for ${gate}`).toMatch(/\S/)
      expect(PHASE_LEGEND_NOTES[gate]?.note, `note for ${gate}`).toMatch(/\S/)
    }
  })
})

describe('renderPhaseLegendBlock', () => {
  it('tags every list item with its PHASE_ORDER id', () => {
    const block = renderPhaseLegendBlock()
    for (const phase of PHASE_ORDER) {
      expect(block).toContain(`data-phase="${phase}"`)
    }
  })

  it('is deterministic — same input renders byte-identically', () => {
    expect(renderPhaseLegendBlock()).toBe(renderPhaseLegendBlock())
  })

  it('wraps the rows in the start/end markers the applier splices on', () => {
    const block = renderPhaseLegendBlock()
    expect(block).toContain('PHASE_LEGEND:START')
    expect(block).toContain('PHASE_LEGEND:END')
  })
})
