import { readVersionedExecutionState } from './versionAdapters.mjs'

const OPEN_STATES = new Set(['confirmed', 'diagnosing', 'reprobe_requested'])
const ageStatus = (now, timestamp) => !timestamp ? 'unavailable'
  : Date.parse(now) - Date.parse(timestamp) > 5 * 60 * 1000 ? 'stale' : 'fresh'
const newest = (rows, field) => [...(rows ?? [])].filter((row) => row?.[field])
  .sort((left, right) => String(right[field]).localeCompare(String(left[field])))[0] ?? null
const sortedBlockers = (rows) => [...(rows ?? [])].sort((left, right) => {
  const open = Number(OPEN_STATES.has(right.state)) - Number(OPEN_STATES.has(left.state))
  return open || String(left.blocker_id).localeCompare(String(right.blocker_id))
})

const heldSummary = (rows, heldIds) => {
  if (!rows) return { total: null, status_counts: null, held_attempted: null, held_unattempted: null }
  const held = rows.filter((row) => heldIds.has(row.id) || heldIds.has(row.unit_id)
    || row.member_ids?.some((id) => heldIds.has(id)))
  return { total: rows.length,
    status_counts: rows.reduce((out, row) => ({ ...out, [row.status]: (out[row.status] ?? 0) + 1 }), {}),
    held_attempted: held.filter((row) => row.attempted).length,
    held_unattempted: held.filter((row) => !row.attempted).length }
}

const auxiliarySummary = (rows, heldIds) => heldSummary((rows ?? []).map((row) => typeof row === 'string'
  ? { id: row, status: 'pending', attempted: false }
  : { id: row.aux_id ?? row.id, status: row.status ?? row.outcome ?? 'pending', attempted: row.attempted === true }), heldIds)
const terminal = (units) => units?.length > 0
  && units.every((unit) => !['pending', 'running', 'manual_required'].includes(unit.status))
const controlState = ({ errors, blockers, units, policyMode, persistedState, auxiliary, policyAdmission }) => {
  if (errors.length > 0) return 'needs_attention'
  if (policyAdmission) return 'needs_attention'
  if (policyMode === 'enforce' && blockers.some((blocker) => OPEN_STATES.has(blocker.state))) return 'paused_blocker'
  if (persistedState === 'paused_budget' || auxiliary?.some((row) => row.status === 'budget_exhausted')) return 'paused_budget'
  if (persistedState === 'needs_attention') return 'needs_attention'
  if (!terminal(units)) return 'running'
  return units.some((unit) => ['fail', 'blocked', 'unsupported', 'cancelled'].includes(unit.status))
    ? 'completed_partial' : 'completed'
}
const canonicalUsage = (usage) => usage?.canonical ?? usage
const measured = (source, value) => Number.isFinite(value) && source?.coverage_status !== 'not_reported'
const provenanceOf = (source, value) => !measured(source, value) ? 'unavailable'
  : source?.coverage_status === 'complete' ? 'known' : 'partial'
const timeProjection = (usage) => {
  const source = canonicalUsage(usage)
  const duration = source?.totals?.duration_ms
  return { wall_seconds: null, active_seconds: measured(source, duration) ? duration / 1000 : null, idle_seconds: null,
    provenance: provenanceOf(source, duration) }
}
const costProjection = (usage) => {
  const source = canonicalUsage(usage)
  const amount = source?.totals?.usd_estimate
  return { amount: measured(source, amount) ? amount : null, currency: 'USD',
    provenance: provenanceOf(source, amount) }
}
const findingProjection = (findings) => {
  const summary = Array.isArray(findings) ? null : findings?.summary ?? null
  const rows = Array.isArray(findings) ? findings : findings?.records ?? []
  const candidates = rows.filter((finding) => finding.state === 'candidate' || finding.candidate === true)
  const candidateIds = new Set(candidates)
  return { summary, confirmed: rows.filter((finding) => !candidateIds.has(finding)), candidates }
}

export function buildLiveProgress(input) {
  const execution = readVersionedExecutionState(input)
  const blockers = sortedBlockers(input.blockers)
  const heldIds = new Set(blockers.filter((blocker) => input.policyMode === 'enforce' && OPEN_STATES.has(blocker.state))
    .flatMap((blocker) => blocker.derived_hold_ids ?? blocker.affected_ids ?? []))
  const meaningful = newest((input.observations ?? []).filter((row) => row.observation_kind !== 'heartbeat'), 'observed_at')
  const child = newest(input.observations, 'observed_at')
  const parent = newest(input.ticks, 'observed_at')
  const errors = input.inputErrors ?? []
  const top = blockers.find((blocker) => OPEN_STATES.has(blocker.state)) ?? null
  const state = controlState({ errors, blockers, units: execution.units, policyMode: input.policyMode,
    persistedState: input.persistedControlState, auxiliary: input.auxiliary,
    policyAdmission: input.policyAdmission })
  return { schema_version: 'qbt-live-progress/v1', run_identity: { run_id: input.runId ?? null },
    policy_mode: input.policyMode ?? 'legacy', policy_state: input.policyState
      ?? (['off', 'observe', 'enforce'].includes(input.policyMode) ? 'committed' : 'legacy'), control_state: state,
    source_versions: input.sourceVersions ?? {}, event_cursor: input.eventCursor ?? input.observations?.length ?? 0,
    generated_at: input.now,
    coverage: { scenarios: heldSummary(execution.scenarios, heldIds), units: heldSummary(execution.units, heldIds),
      checks: heldSummary(execution.checks, heldIds), auxiliary: auxiliarySummary(input.auxiliary ?? [], heldIds) },
    policy_admission: input.policyAdmission ?? null,
    blockers, observations: input.observations ?? [], findings: findingProjection(input.findings), lanes: input.lanes ?? null,
    liveness: { parent: { observed_at: parent?.observed_at ?? null, status: ageStatus(input.now, parent?.observed_at) },
      child: { observed_at: child?.observed_at ?? null, status: ageStatus(input.now, child?.observed_at) },
      meaningful_progress: meaningful,
      freshness: errors.length ? 'partial' : ageStatus(input.now, meaningful?.observed_at ?? child?.observed_at) },
    next_action: input.policyAdmission ? { action: input.policyAdmission.next_action,
      blocker_id: null, reason: input.policyAdmission.reason }
      : top ? { action: top.next_action ?? 'repair_prerequisite', blocker_id: top.blocker_id,
      reason: top.prerequisite_id ?? null }
      : { action: state.startsWith('completed') ? 'complete' : 'continue', blocker_id: null, reason: null },
    time: timeProjection(input.usage), cost: costProjection(input.usage), input_errors: errors }
}

export function formatLiveProgress(live) {
  const units = live.coverage?.units ?? {}
  const sourceState = live.input_errors?.length > 0 ? 'partial' : (live.liveness?.freshness ?? 'unavailable')
  const blocker = live.next_action?.blocker_id ? ` (${live.next_action.blocker_id})` : ''
  return ['Current execution:',
    `  control: ${live.control_state}  source state: ${sourceState}`,
    `  units: ${units.total ?? 'unknown'}  held attempted: ${units.held_attempted ?? 'unknown'}  held unattempted: ${units.held_unattempted ?? 'unknown'}`,
    `  next action: ${live.next_action?.action ?? 'unavailable'}${blocker}`].join('\n')
}
