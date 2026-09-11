// Pure: why an execution tick launched nothing, or why a later resume sat idle.
// Closed reason set only. No I/O, no argument mutation.

export const PARENT_IDLE_MS = 15 * 60 * 1000

export const SCHEDULER_WAIT_REASONS = Object.freeze([
  'launched',
  'awaiting_inflight',
  'unmet_artifact',
  'affinity_wait',
  'no_free_lane',
  'termination_fence',
  'deadlock',
  'parent_idle_after_spawn',
  'complete',
])

function ids(value) {
  return Array.isArray(value) ? [...value] : []
}

function parsedMs(value) {
  if (typeof value !== 'string' || value.trim() === '') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export function lastProgressOrSpawnAt(events) {
  const stamps = (Array.isArray(events) ? events : [])
    .filter((event) => event?.kind === 'progress' || event?.kind === 'spawn')
    .map((event) => event.timestamp)
    .filter((stamp) => typeof stamp === 'string' && stamp)
  return stamps.at(-1) ?? null
}

function isParentIdle(input, eligible) {
  const last = parsedMs(input.last_progress_or_spawn_at)
  const now = parsedMs(input.now)
  if (last == null || now == null || eligible.length === 0) return false
  return now - last >= PARENT_IDLE_MS
}

function classifyWithoutIdle(input, launched, eligible, inflight) {
  const affinitySkipped = ids(input.affinity_skipped_ids)
  const unmet = ids(input.unmet_artifact_ids)
  if (input.termination_required) return 'termination_fence'
  if (launched.length > 0) return 'launched'
  if (inflight.length > 0) return 'awaiting_inflight'
  if (affinitySkipped.length > 0) return 'affinity_wait'
  if (eligible.length > 0 && input.available_lanes === 0) return 'no_free_lane'
  if (input.outstanding && eligible.length === 0 && inflight.length === 0) {
    return unmet.length > 0 ? 'unmet_artifact' : 'deadlock'
  }
  return 'complete'
}

export function classifySchedulerWait(input = {}) {
  const eligible_unit_ids = ids(input.eligible_unit_ids)
  const launched_unit_ids = ids(input.launched_unit_ids)
  const inflight = ids(input.inflight_unit_ids)
  const reason = isParentIdle(input, eligible_unit_ids)
    ? 'parent_idle_after_spawn'
    : classifyWithoutIdle(input, launched_unit_ids, eligible_unit_ids, inflight)
  return { reason, eligible_unit_ids, launched_unit_ids }
}

export function waitReasonFromIdleKind(kind) {
  return kind === 'awaiting-inflight' ? 'awaiting_inflight' : kind
}

export function buildSchedulerWaitEvent({
  stage = 'execution',
  attempt = 1,
  reason,
  eligible_unit_ids = [],
  launched_unit_ids = [],
  at,
}) {
  return {
    kind: 'scheduler_wait',
    stage,
    attempt,
    id: `${reason}::${at}`,
    reason,
    eligible_unit_ids: ids(eligible_unit_ids),
    launched_unit_ids: ids(launched_unit_ids),
    at,
  }
}

export function shouldPersistSchedulerWait(wait, launchedCount) {
  if (wait?.reason === 'parent_idle_after_spawn') return true
  return launchedCount === 0
}

export function waitRecordsFromEvents(events) {
  return (Array.isArray(events) ? events : [])
    .filter((event) => event?.kind === 'scheduler_wait')
    .map((event) => ({
      reason: event.reason,
      at: event.at ?? event.timestamp,
      eligible_unit_ids: ids(event.eligible_unit_ids),
      launched_unit_ids: ids(event.launched_unit_ids),
    }))
}

const OUTSTANDING_BLOCK_CODES = new Set([
  'DEPENDENCY_UNMET', 'SETUP_BLOCKED', 'OBJECT_COMPONENT_NOT_READY', 'RETRY_EXHAUSTED',
])

export function waitInputFromBlocked(blocked, extras = {}) {
  const entries = blocked instanceof Map ? [...blocked.entries()] : []
  const outstandingEntries = entries.filter(([, reason]) => OUTSTANDING_BLOCK_CODES.has(reason?.code))
  const unmet_artifact_ids = outstandingEntries
    .filter(([, reason]) => reason?.code === 'DEPENDENCY_UNMET' && reason?.detail?.type === 'requires_artifact')
    .map(([id]) => id)
  return {
    launched_unit_ids: [],
    eligible_unit_ids: extras.eligible_unit_ids ?? [],
    inflight_unit_ids: extras.inflight_unit_ids ?? [],
    affinity_skipped_ids: extras.affinity_skipped_ids ?? [],
    termination_required: extras.termination_required === true,
    available_lanes: extras.available_lanes ?? 0,
    last_progress_or_spawn_at: extras.last_progress_or_spawn_at ?? null,
    now: extras.now,
    outstanding: extras.outstanding ?? outstandingEntries.length > 0,
    unmet_artifact_ids,
  }
}
