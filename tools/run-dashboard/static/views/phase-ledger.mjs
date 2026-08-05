import { $, clear } from '../core/dom.mjs'
import { phaseRow } from './phase-row.mjs'

export const PHASE_FILTERS = {
  all: () => true,
  exceptions: (phase) => phase.disposition !== 'closed_clean',
  errors: (phase) => phase.totals.errors_recorded > 0 || phase.totals.gate_failures > 0 || phase.outstanding_count > 0,
}

export function applyLedgerTracks(ctx, box, phases) {
  const widest = (values) => values.reduce((longest, value) => Math.max(longest, String(value || '').length), 0)
  const labels = phases.filter((phase) => phase.label !== phase.stage).map((phase) => phase.label)
  box.style.setProperty('--ph-nm', Math.min(8, widest(labels)) + 'ch')
  box.style.setProperty('--ph-stg', Math.min(22, Math.max(12, widest(phases.map((phase) => phase.stage)) + 2)) + 'ch')
}

export function renderPhases(ctx, onAnnotate) {
  const box = $(ctx, 'phases')
  if (!box) return
  clear(ctx, box)
  const keep = PHASE_FILTERS[ctx.state.phaseFilter] || PHASE_FILTERS.all
  const phases = ctx.state.detail.phases.filter(keep)
  // Sized from the FILTERED set, so the columns fit what is actually on screen
  // rather than what a hidden row would have needed.
  applyLedgerTracks(ctx, box, phases)
  for (const phase of phases) box.appendChild(phaseRow(ctx, ctx.state.detail.run, phase, onAnnotate))
  $(ctx, 'phcount').textContent = phases.length + ' of ' + ctx.state.detail.phases.length + ' phases shown'
}

export function toggleAllPhases(ctx) {
  const rows = Array.from(ctx.document.querySelectorAll('#phases .ph'))
  const openAll = rows.some((row) => !row.classList.contains('open'))
  for (const row of rows) row.classList.toggle('open', openAll)
}
