import { appendUnitEvent } from '../coverage-contract/checkJournal.mjs'

export function resolveV3PauseCauses(causes, resolution) {
  const resolvedId = resolution?.successful ? resolution.blocker_id : null
  const unresolved = causes.filter((cause) => cause.blocker_id !== resolvedId)
  return { unresolved, paused: unresolved.length > 0, resolved: causes.filter((cause) => cause.blocker_id === resolvedId) }
}

export function recoverV3Document(document, resolution) {
  const causes = resolveV3PauseCauses(document.pause_causes ?? [], resolution)
  const resolved = causes.resolved[0]
  if (!resolved) return { ...document, pause_causes: causes.unresolved, paused: causes.paused }
  const history = document.pause_cause_history ?? []
  const alreadyResolved = history.some((entry) => entry.type === 'pause_cause_resolved'
    && entry.blocker_id === resolution.blocker_id && entry.aux_id === resolution.aux_id
    && entry.generation === resolution.generation)
  const attempted = new Set(document.events.filter((event) => (event.attempt ?? 1) > 0)
    .map((event) => event.unit_id))
  const remainingHeld = new Set(causes.unresolved.flatMap((cause) => cause.derived_hold_ids ?? []))
  const latest = new Map(document.events.map((event) => [event.unit_id, event]))
  const eligible = (resolved.derived_hold_ids ?? []).filter((unitId) => {
    const event = latest.get(unitId)
    return event?.attempt === 0 && event.status === 'blocked'
      && event.evidence?.blocker_id === resolution.blocker_id
      && !attempted.has(unitId) && !remainingHeld.has(unitId)
  })
  const events = eligible.reduce((rows, unitId) => appendUnitEvent(rows, {
    unit_id: unitId, status: 'pending', attempt: 0, reason: 'pause_cause_resolved',
    evidence: { blocker_id: resolution.blocker_id, aux_id: resolution.aux_id,
      generation: resolution.generation },
  }), document.events)
  const resolvedEntry = { type: 'pause_cause_resolved', blocker_id: resolution.blocker_id,
    aux_id: resolution.aux_id, generation: resolution.generation,
    reset_epoch: resolution.reset_epoch, evidence_refs: resolution.evidence_refs ?? [] }
  return { ...document, events, pause_causes: causes.unresolved, paused: causes.paused,
    pause_cause_history: alreadyResolved ? history : [...history, resolvedEntry] }
}
export const appendDerivedPendingAfterRecovery = (units, resolution) => units.map((unit) => resolution.pending.includes(unit.id) ? { ...unit, status: 'pending' } : unit)

export async function applyV3ScopedAdmission({ runDir, runnable, state, stagedTask, stagedRun,
  filter, save }) {
  const controlled = await filter(runDir, runnable)
  if (controlled.admitted.length > 0 || controlled.held.length === 0) {
    return { runnable: controlled.admitted, pausedState: null }
  }
  const pausedState = { ...state, task: stagedTask,
    run: { ...stagedRun, control_state: 'paused_blocker' } }
  await save(pausedState)
  return { runnable: [], pausedState }
}
