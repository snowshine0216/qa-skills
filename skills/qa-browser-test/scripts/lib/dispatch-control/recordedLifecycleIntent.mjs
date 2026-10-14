import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const runtimeIdentity = (termination) => Object.freeze({
  dispatch_digest: termination.identity.dispatch_digest,
  runtime: termination.binding.runtime,
  task_handle: termination.binding.task_handle,
  termination_receipt_digest: termination.confirmation.receipt_digest,
})

const leaseIdentity = (record) => Object.freeze({
  lane: record.lane ?? null,
  session: record.session ?? null,
  session_owner_dir: record.session_owner_dir ?? null,
  lease_requirements: record.lease_requirements ?? null,
})

const sourceDomain = (events) => events.filter((event) => (
  event.kind !== 'dispatch_lifecycle_intent' && event.kind !== 'dispatch_lifecycle_applied'
))

const sourceCursor = (events) => Object.freeze({
  event_count: sourceDomain(events).length,
  event_digest: sha256Bytes(canonicalLeanJson(sourceDomain(events))),
})

export function lifecycleIntent({ runDir, record, events, action, termination, observedAt }) {
  const identity = Object.freeze({
    run_dir: runDir, stage: record.stage, kind: record.unit_kind,
    unit_id: record.unit_id, generation: record.generation, attempt: record.generation,
    dispatch_digest: record.dispatch_identity.dispatch_digest,
  })
  const base = {
    schema_version: 'qbt-recorded-lifecycle-intent/v1', identity,
    source_cursor: sourceCursor(events), lease_identity: leaseIdentity(record),
    runtime_identity: runtimeIdentity(termination), action_kind: action.kind,
    reserved_at: observedAt,
  }
  return Object.freeze({ ...base, intent_id: sha256Bytes(canonicalLeanJson(base)),
    record: Object.freeze(structuredClone(record)), action: Object.freeze(structuredClone(action)) })
}

export function lifecycleIntentEvent(intent) {
  const { record: _record, action: _action, ...durable } = intent
  return Object.freeze({ kind: 'dispatch_lifecycle_intent', ...durable,
    stage: intent.identity.stage, id: intent.identity.unit_id,
    unit_kind: intent.identity.kind, attempt: intent.identity.generation,
    timestamp: intent.reserved_at })
}

export function lifecycleAppliedEvent(intent, observedAt) {
  return Object.freeze({
    kind: 'dispatch_lifecycle_applied', intent_id: intent.intent_id,
    stage: intent.identity.stage, id: intent.identity.unit_id,
    unit_kind: intent.identity.kind, attempt: intent.identity.generation,
    timestamp: observedAt,
  })
}

export async function performLifecycleIntents(intents, close, sessionOwnerDir) {
  return Promise.all(intents.map(async (intent) => {
    const record = intent.record
    const owner = record.session_owner_dir ?? sessionOwnerDir
    const closed = record.session ? await close({ session: record.session, sessionOwnerDir: owner })
      : { ok: true, gone: true }
    return Object.freeze({
      schema_version: 'qbt-recorded-lifecycle-receipt/v1', intent_id: intent.intent_id,
      identity: intent.identity, runtime_identity: intent.runtime_identity, closed,
    })
  }))
}

export function receiptMatchesIntent(receipt, intent) {
  return receipt?.schema_version === 'qbt-recorded-lifecycle-receipt/v1'
    && receipt.intent_id === intent.intent_id
    && canonicalLeanJson(receipt.identity) === canonicalLeanJson(intent.identity)
    && canonicalLeanJson(receipt.runtime_identity) === canonicalLeanJson(intent.runtime_identity)
}

export function sourceCursorMatches(events, intent) {
  const source = sourceDomain(events)
  return source.length === intent.source_cursor.event_count
    && sha256Bytes(canonicalLeanJson(source)) === intent.source_cursor.event_digest
}

export function liveRecordMatchesIntent(record, intent) {
  return record?.unit_id === intent.identity.unit_id
    && record.generation === intent.identity.generation
    && record.dispatch_identity?.dispatch_digest === intent.identity.dispatch_digest
    && canonicalLeanJson(leaseIdentity(record)) === canonicalLeanJson(intent.lease_identity)
}

export function terminationMatchesIntent(termination, intent) {
  if (termination?.status !== 'confirmed') return false
  return canonicalLeanJson(runtimeIdentity(termination)) === canonicalLeanJson(intent.runtime_identity)
}
