import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { auxiliaryIdentity } from './auxiliaryIdentity.mjs'

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)

function currentScope(request, bindings) {
  if (request.reason === 'meaningful_progress_stalled') return true
  return request.parent_planned_ids.length > 0 && request.parent_planned_ids.every((id) => (
    bindings.find((binding) => binding.unit_id === id)?.requires ?? []
  ).some((requirement) => same(requirement.scope, request.scope)
    && (requirement.reset_epoch ?? 'initial') === request.reset_epoch
    && (request.reason !== 'readiness_failed'
      || requirement.prerequisite_id === request.prerequisite_id)))
}

function currentReadinessFailure(request, events, policyFingerprint) {
  if (request.reason !== 'readiness_failed') return true
  if (typeof request.prerequisite_id !== 'string' || !request.prerequisite_id) return false
  const latest = events.filter((event) => ['prerequisite_readiness_failed', 'prerequisite_ready']
    .includes(event.type) && event.policy_fingerprint === policyFingerprint
    && event.prerequisite_id === request.prerequisite_id
    && event.reset_epoch === request.reset_epoch && same(event.scope, request.scope)).at(-1)
  return latest?.type === 'prerequisite_readiness_failed'
}

// A persisted tick is an intent, not evidence that its spawn handoff was consumed.
export async function replayPendingDiagnoses({ runDir, requests, ticks, runtimeEvents, committed, controllerEvents }) {
  const prior = new Map(ticks.flatMap((tick) => tick.auxiliary_requests ?? [])
    .filter((request) => request.subtype === 'diagnosis')
    .map((request) => [request.request_id, request]))
  const booked = await readStageDispatches(runDir, 'execution')
  const delivered = new Set([
    ...booked.filter((record) => record.unit_kind === 'auxiliary').map((record) => record.unit_id),
    ...runtimeEvents.filter((event) => event.kind === 'object_start'
      && event.unit_kind === 'auxiliary').map((event) => event.object_name),
  ])
  return [...new Map(requests.map((request) => [request.request_id,
    prior.get(request.request_id) ?? request])).values()]
    .filter((request) => currentScope(request, committed.bindings.bindings)
      && currentReadinessFailure(request, controllerEvents, committed.policy.manifest_digest)
      && !delivered.has(auxiliaryIdentity(request)))
}
