export function releaseDerivedHolds(units, { blockerId, remainingBlockerIds }) {
  const remaining = new Set(remainingBlockerIds)
  return units.reduce((out, unit) => {
    if (!(unit.held_by ?? []).includes(blockerId) || (unit.held_by ?? []).some((id) => id !== blockerId && remaining.has(id))) return out
    if ((unit.attempt_count ?? 0) === 0 && !['fail', 'pass'].includes(unit.status)) return { ...out, pending: [...out.pending, unit.id] }
    return { ...out, preserved: [...out.preserved, unit.id] }
  }, { pending: [], preserved: [] })
}
export const requestBlockerReprobe = (blocker, evidenceRef) => ({ type: 'blocker_reprobe_requested', blocker_id: blocker.blocker_id, scope: blocker.scope, reset_epoch: blocker.reset_epoch, evidence_ref: evidenceRef })

export function resolutionReprobeEnvelope(source, blockerId, requestId, evidenceRef) {
  const candidate = source.blocker_candidate
  return {
    schema_version: 'qbt-auxiliary/v1', run_id: source.run_id, subtype: 'reprobe',
    scope: candidate.scope, reset_epoch: candidate.reset_epoch, parent_planned_ids: [source.unit_id],
    body: { blocker_id: blockerId, request_id: requestId,
      steps: candidate.reprobe_steps ?? ['Verify prerequisite'],
      oracle: candidate.oracle ?? { kind: 'prerequisite_ready', expected: true },
      required_evidence: [evidenceRef], reset_recipe: candidate.reset_recipe ?? [] },
    budgets: { max_active_seconds: 300, max_attempts: 2 },
    lease_requirements: candidate.lease_requirements ?? {},
  }
}
