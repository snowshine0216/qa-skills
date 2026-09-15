import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendSchedulerWaitEvent } from '../unit-commit/eventsLogger.mjs'
import {
  classifySchedulerWait,
  lastProgressOrSpawnAt,
  shouldPersistSchedulerWait,
  waitInputFromBlocked,
  waitReasonFromIdleKind,
} from './schedulerWaitReason.mjs'

async function writeWait(runDir, wait, at) {
  const launchedCount = Array.isArray(wait?.launched_unit_ids) ? wait.launched_unit_ids.length : 0
  if (!shouldPersistSchedulerWait(wait, launchedCount)) return
  await appendSchedulerWaitEvent(runDir, { ...wait, at })
}

export async function persistClassifiedWait(runDir, wait, at) {
  await writeWait(runDir, wait, at ?? nowIso())
}

export function poolWaitClock(events, now) {
  return { last_progress_or_spawn_at: lastProgressOrSpawnAt(events), now }
}

export async function persistPreparedPoolWait(runDir, wait, now) {
  await persistClassifiedWait(runDir, wait, now)
}

export async function persistIdleWait(runDir, idle, { events, now } = {}) {
  const at = now ?? nowIso()
  const inflight = idle?.kind === 'awaiting-inflight' ? idle.units : []
  const classified = classifySchedulerWait({
    launched_unit_ids: [],
    eligible_unit_ids: [],
    inflight_unit_ids: inflight,
    affinity_skipped_ids: [],
    termination_required: false,
    available_lanes: inflight.length > 0 ? 0 : 1,
    last_progress_or_spawn_at: lastProgressOrSpawnAt(events),
    now: at,
    outstanding: idle?.kind === 'deadlock',
  })
  const reason = classified.reason === 'parent_idle_after_spawn'
    ? classified.reason
    : waitReasonFromIdleKind(idle?.kind)
  await writeWait(runDir, { ...classified, reason }, at)
}

export async function persistTerminationWait(runDir, { now } = {}) {
  const at = now ?? nowIso()
  await writeWait(runDir, classifySchedulerWait({
    launched_unit_ids: [],
    eligible_unit_ids: [],
    inflight_unit_ids: [],
    affinity_skipped_ids: [],
    termination_required: true,
    available_lanes: 0,
    last_progress_or_spawn_at: null,
    now: at,
    outstanding: true,
  }), at)
}

export async function persistNoSelectionWait(runDir, blocked, extras = {}) {
  const at = extras.now ?? nowIso()
  await writeWait(runDir, classifySchedulerWait(waitInputFromBlocked(blocked, { ...extras, now: at })), at)
}
