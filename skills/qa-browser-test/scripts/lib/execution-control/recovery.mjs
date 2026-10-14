export function releaseDerivedHolds(units, { blockerId, remainingBlockerIds }) {
  const remaining = new Set(remainingBlockerIds)
  return units.reduce((out, unit) => {
    if (!(unit.held_by ?? []).includes(blockerId) || (unit.held_by ?? []).some((id) => id !== blockerId && remaining.has(id))) return out
    if ((unit.attempt_count ?? 0) === 0 && !['fail', 'pass'].includes(unit.status)) return { ...out, pending: [...out.pending, unit.id] }
    return { ...out, preserved: [...out.preserved, unit.id] }
  }, { pending: [], preserved: [] })
}
export const requestBlockerReprobe = (blocker, evidenceRef) => ({ type: 'blocker_reprobe_requested', blocker_id: blocker.blocker_id, scope: blocker.scope, reset_epoch: blocker.reset_epoch, evidence_ref: evidenceRef })
