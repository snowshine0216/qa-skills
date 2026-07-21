// Pure I/O layer: idempotent JSONL append for stage lifecycle events.
// Reads/writes <runDir>/events.jsonl — one JSON object per line.
import { readFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent } from '../../../../../lib/cost-tracker/index.mjs'
import { withCommitLock } from './commitLock.mjs'

const EVENTS_FILE = 'events.jsonl'

// Idempotency key. Optional `id` lets event kinds carrying their own identifier
// (scenario_start, scenario_end, progress) key uniquely without colliding with
// legacy stage-level events whose id is absent.
function idempotencyKey(event) {
  const idPart = (event.id !== undefined && event.id !== null) ? `::${event.id}` : ''
  return `${event.kind}::${event.stage}::${event.attempt}${idPart}`
}

export async function readEvents(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  return raw.split('\n').filter(l => l.trim()).flatMap(l => {
    try { return [JSON.parse(l)] } catch { return [] }
  })
}

// Lockless body — read-modify-write. Only safe to call while the commit lock is held.
async function appendEventLocked(runDir, event) {
  const existing = await readEvents(runDir)
  const key = idempotencyKey(event)
  if (existing.some(e => idempotencyKey(e) === key)) return
  await appendFile(join(runDir, EVENTS_FILE), JSON.stringify(event) + '\n', 'utf8')
}

// Public: takes the shared commit lock unless the caller already holds it (locked:true).
export async function appendEvent(runDir, event, { locked = false } = {}) {
  if (locked) return appendEventLocked(runDir, event)
  return withCommitLock(runDir, () => appendEventLocked(runDir, event))
}

export async function appendStartEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildStartEvent({ stage, attempt, timestamp }))
}

export async function appendEndEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildEndEvent({ stage, attempt, timestamp }))
}

export async function appendScenarioStartEvent(runDir, { stage, attempt = 1, scenario_id, timestamp }) {
  await appendEvent(runDir, {
    kind: 'scenario_start', stage, attempt, id: scenario_id, scenario_id, timestamp,
  })
}

export async function appendScenarioEndEvent(runDir, { stage, attempt = 1, scenario_id, status, timestamp }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'scenario_end', stage, attempt, id: scenario_id, scenario_id, status, timestamp,
  }, opts)
}

export async function appendProgressEvent(runDir, { stage, attempt = 1, resume_count, timestamp }) {
  await appendEvent(runDir, {
    kind: 'progress', stage, attempt, id: String(resume_count), resume_count, timestamp,
  })
}

export async function appendObjectStartEvent(runDir, { stage, attempt = 1, object_name, timestamp }) {
  await appendEvent(runDir, {
    kind: 'object_start', stage, attempt, id: object_name, object_name, timestamp,
  })
}

export async function appendObjectEndEvent(runDir, { stage, attempt = 1, object_name, status, timestamp }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'object_end', stage, attempt, id: object_name, object_name, status, timestamp,
  }, opts)
}

export async function appendSpawnEvent(runDir, { stage, attempt = 1, subagent, unit_id, manifest_path, timestamp }) {
  const id = unit_id ? `${stage}::${subagent}::${unit_id}::${attempt}` : `${stage}::${subagent}::${attempt}`
  await appendEvent(runDir, {
    kind: 'spawn',
    stage,
    attempt,
    id,
    subagent,
    ...(unit_id !== undefined ? { unit_id } : {}),
    manifest_path,
    timestamp,
  })
}

// coverage-contract v2 (Task 7, ADR 0024 decision 7): a producer unit's scratch artifact
// became ready — the `requires_artifact` signal a typed-dependency consumer's eligibility
// check (coverage-contract/scheduler.mjs isUnitEligible) looks for. id keyed on unit_id
// alone (not scratch_fingerprint) so a re-processed resume for the SAME (stage, attempt,
// unit_id) is a no-op even if the caller recomputes an identical fingerprint.
export async function appendArtifactReadyEvent(runDir, { stage, attempt = 1, unit_id, scratch_fingerprint, timestamp }) {
  await appendEvent(runDir, {
    kind: 'artifact_ready', stage, attempt, id: unit_id, unit_id, scratch_fingerprint, timestamp,
  })
}

// coverage-contract v2 (Task 7, ADR 0024 decision 6): a failure-triggered expansion
// decision (coverage-contract/scheduler.mjs activateAfterFailure) was computed — persists
// WHICH checks got activated and by which trigger, for a later stage to consume when it
// re-plans/re-dispatches. id keyed on trigger_check_id so re-processing the same trigger
// on resume never double-records the activation.
export async function appendChecksActivatedEvent(runDir, { stage, attempt = 1, trigger_check_id, activated_check_ids, timestamp }) {
  await appendEvent(runDir, {
    kind: 'checks_activated', stage, attempt, id: trigger_check_id, trigger_check_id, activated_check_ids, timestamp,
  })
}
