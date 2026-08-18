// S10 finding #9 — the Phase-Loop Truth Table, derived from PHASE_ORDER.
//
// The published card used to be hand-maintained, and had drifted to 11 of the
// 14 pipeline phases: phase_1_evidence_gathering, phase_2_artifact_index and
// phase_7_finalization had no row at all. Nobody noticed because nothing
// compared the doc to the pipeline.
//
// (The plan recorded this finding as a "16 stages vs 14" miscount. That number
// is from the dashboard mockup; the real doc never stated a stage count. The
// defect was missing rows, not a wrong total — worth stating accurately,
// because "fix the number" would have left all three phases undocumented.)
//
// Pure module: no fs, no process. The applier owns the I/O.
import { PHASE_ORDER, PHASE_ORDER_SIMPLIFIED } from '../workflowState/phaseOrder.mjs'
import { PHASE_LEGEND_NOTES, PHASE_LEGEND_FOOTER } from './phaseLegendNotes.mjs'

export { PHASE_LEGEND_NOTES } from './phaseLegendNotes.mjs'

export const LEGEND_START = '<!-- PHASE_LEGEND:START — generated from PHASE_ORDER by scripts/lib/docs/applyPhaseLegend.mjs · do not hand-edit -->'
export const LEGEND_END = '<!-- PHASE_LEGEND:END -->'

/**
 * One row per `order` entry (default: comprehensive PHASE_ORDER).
 *
 * Throws on drift in EITHER direction — a phase with no note, or a note for a
 * phase that is not in either generator order. Both are documentation bugs,
 * and a throw here is what converts them into a red test instead of a silent
 * omission. Default emission stays the comprehensive fourteen so the published
 * workflow card does not silently grow.
 *
 * @param {Record<string, {label: string, note: string}>} [notes]
 * @param {readonly string[]} [order]
 * @returns {Array<{phase: string, label: string, note: string}>}
 */
export function buildPhaseLegendRows(notes = PHASE_LEGEND_NOTES, order = PHASE_ORDER) {
  const missing = order.filter((phase) => !notes[phase])
  if (missing.length > 0) {
    throw new Error(`phase legend is missing a note for: ${missing.join(', ')}`)
  }
  const known = new Set([...PHASE_ORDER, ...PHASE_ORDER_SIMPLIFIED])
  const ghosts = Object.keys(notes).filter((phase) => !known.has(phase))
  if (ghosts.length > 0) {
    throw new Error(`phase legend documents phases absent from PHASE_ORDER: ${ghosts.join(', ')}`)
  }
  return order.map((phase) => ({ phase, label: notes[phase].label, note: notes[phase].note }))
}

const renderRow = ({ phase, label, note }) =>
  `        <li data-phase="${phase}">• <strong>${label}</strong> — ${note}</li>`

/**
 * The marker-delimited HTML block the workflow doc carries verbatim.
 * Deterministic: a pure function of PHASE_ORDER and the notes table.
 *
 * @param {Record<string, {label: string, note: string}>} [notes]
 * @returns {string}
 */
export function renderPhaseLegendBlock(notes = PHASE_LEGEND_NOTES) {
  return [
    `      ${LEGEND_START}`,
    '      <ul>',
    ...buildPhaseLegendRows(notes).map(renderRow),
    `        <li>• ${PHASE_LEGEND_FOOTER}</li>`,
    '      </ul>',
    `      ${LEGEND_END}`,
  ].join('\n')
}
