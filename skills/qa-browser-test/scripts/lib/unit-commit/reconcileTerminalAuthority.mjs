import { withCommitLock } from './commitLock.mjs'
import { canonicalResultSha256, resolveCurrentGenerationState } from './currentGenerationFence.mjs'
import { readOrRepairPlannedReceipt } from './plannedActiveReceipt.mjs'

const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const entryId = (kind, entry) => kind === 'object' ? entry.name : entry.id
const eventId = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const terminalEvent = (kind, event) => kind === 'scenario'
  ? event.kind === 'scenario_end'
  : event.kind === 'object_end' && (event.unit_kind ?? 'object') === 'object'

function currentCompletedGeneration(events, kind, unitId) {
  if (resolveCurrentGenerationState(events, kind, unitId).active) return null
  const stalled = kind === 'scenario' ? 'scenario_attempt_stalled' : 'object_attempt_stalled'
  const starts = kind === 'scenario'
    ? new Set(['scenario_start', 'scenario_synthetic_start']) : new Set(['object_start'])
  const lifecycle = events.filter((event) => eventId(event) === unitId
    && (starts.has(event.kind) || terminalEvent(kind, event) || event.kind === stalled))
  const latest = lifecycle.at(-1)
  return latest && terminalEvent(kind, latest) ? latest.attempt : null
}

async function exactAuthority(input) {
  const currentDigest = canonicalResultSha256(input.entry.result)
  const generation = input.activeUnit?.generation
    ?? currentCompletedGeneration(input.events, input.kind, input.unitId)
  if (!generation) return false
  const receipt = await readOrRepairPlannedReceipt({ runDir: input.runDir,
    kind: input.kind, unitId: input.unitId, generation })
  return receipt?.frozen_result_sha256 === currentDigest
}

async function authorizedKind(input, kind, entries) {
  const filtered = []
  for (const entry of entries) {
    const unitId = entryId(kind, entry)
    if (input.activeUnit && (input.activeUnit.kind !== kind || input.activeUnit.unitId !== unitId)) {
      continue
    }
    if (await exactAuthority({ ...input, kind, entry, unitId })) filtered.push(entry)
  }
  return filtered
}

const activeEvent = (event, active) => eventId(event) === active.unitId
  && (active.kind === 'scenario' ? event.kind.startsWith('scenario_')
    : event.kind.startsWith('object_') && (event.unit_kind ?? 'object') === 'object')

export async function authorizePlannedReconcile(input) {
  const [objectResults, scenarioResults] = await Promise.all([
    authorizedKind(input, 'object', input.objectResults),
    authorizedKind(input, 'scenario', input.scenarioResults),
  ])
  const events = input.activeUnit ? input.events.filter((event) => (
    activeEvent(event, input.activeUnit))) : input.events
  return Object.freeze({ objectResults, scenarioResults, events })
}

export function withReconcileClaim(runDir, claim, activeUnit, work) {
  if (activeUnit && !claim) return Promise.reject(fail('RECONCILE_ACTIVE_UNIT_CLAIM_REQUIRED',
    'commit-scoped filtering requires a live claim'))
  return withCommitLock(runDir, work, claim ? { claim } : {})
}
