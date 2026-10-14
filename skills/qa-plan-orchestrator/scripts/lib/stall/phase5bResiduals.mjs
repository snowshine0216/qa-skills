// Phase 5b residual rule (ADR 0037, issue #961).
//
// When the SAME failing checkpoint set recurs in two consecutive 5b rounds and
// none of it is blocking, 5b stops polishing and the current draft is promoted;
// phase 7 lists the leftovers in the plan notice. A recurring BLOCKING
// checkpoint (one that guards coverage or layering) is a Stall (#958) instead.

// Checkpoint 16 guards i18n dialog coverage; Checkpoint 17 guards the
// standard checklist sections / canonical layer tree.
export const BLOCKING_CHECKPOINTS = Object.freeze(['Checkpoint 16', 'Checkpoint 17'])

export const isBlockingCheckpoint = (id) => BLOCKING_CHECKPOINTS.includes(id)

/** Pure: the advance transition that publishes with residual findings. */
export function residualAdvanceTransition(ids) {
  return {
    action: 'advance', currentPhase: 'phase5b', nextPhase: 'phase6',
    reasonCode: 'review_residual', residual_checkpoints: [...ids],
  }
}

const RESIDUAL_LINE_RE = /^[ \t]*-[ \t]+Residual review findings \(phase 5b\):.*$/

/** Pure: the exact notice line. */
export function residualNoticeText(ids) {
  return `Residual review findings (phase 5b): ${ids.join(', ')} recurred unchanged in two consecutive review rounds and were published as known leftovers, not fixed.`
}

const isOutOfScope = (line) => /^-[ \t]+Out of Scope \/ Assumptions\s*$/i.test(line) || /^#{2,3}[ \t]+.*out of scope/i.test(line)

/** Pure: inject (idempotently) the residual notice under Out of Scope / Assumptions. */
export function applyResidualCheckpointNotice(planText, ids) {
  const lines = String(planText ?? '').split('\n').filter((line) => !RESIDUAL_LINE_RE.test(line))
  if (!ids?.length) return lines.join('\n')
  const item = `    - ${residualNoticeText(ids)}`
  const index = lines.findIndex(isOutOfScope)
  if (index === -1) return [...lines, '- Out of Scope / Assumptions', item].join('\n')
  return [...lines.slice(0, index + 1), item, ...lines.slice(index + 1)].join('\n')
}
