import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import {
  assertDispatchGeneration, assertDispatchUnitId, validateDispatchIdentity,
} from '../dispatch-control/dispatchAttemptIdentity.mjs'
import { validateRuntimeBinding } from '../dispatch-control/runtimeTerminationLedger.mjs'
import { runtimeBindingPath } from '../dispatch-control/runtimeTerminationContract.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'

const STAGES = new Set(['execution', 'execution_v3', 'object_creation'])
const KINDS = new Set([
  'scenario', 'object', 'standalone_file', 'standalone', 'strategy_object', 'auxiliary',
])
const OBJECT_KINDS = new Set(['object', 'standalone_file', 'standalone', 'strategy_object', 'auxiliary'])
const canonicalKind = (kind) => ({ standalone: 'standalone_file', strategy_object: 'object' }[kind] ?? kind)
const plainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const present = (value) => typeof value === 'string' && value.length > 0
const fail = (detail) => Object.assign(
  new Error(`AUXILIARY_VOID_PROOF_INVALID: ${detail}`),
  { code: 'AUXILIARY_VOID_PROOF_INVALID' },
)

async function inspectEntry(path) {
  try {
    return { absent: false, info: await lstat(path) }
  } catch (error) {
    if (error.code === 'ENOENT') return { absent: true, info: null }
    throw error
  }
}

async function inspectRunEntry(runDir, segments) {
  let path = runDir
  for (const [index, segment] of segments.entries()) {
    path = join(path, segment)
    const entry = await inspectEntry(path)
    if (entry.absent) return { ...entry, path }
    const parent = index < segments.length - 1
    if (parent && (!entry.info.isDirectory() || entry.info.isSymbolicLink())) {
      throw fail('authority path parent is not a real directory')
    }
    if (!parent) return { ...entry, path }
  }
  throw fail('authority path is empty')
}

async function inspectAttempt(runDir, auxId, generation) {
  const entry = await inspectRunEntry(runDir, ['auxiliary', auxId, 'attempts',
    String(generation), 'attempt.json'])
  if (entry.absent) return { actor: false, lease: false }
  if (!entry.info.isFile() || entry.info.isSymbolicLink()) throw fail('attempt entry is not a regular file')
  const attempt = await readJson(entry.path)
  const typed = plainObject(attempt) && attempt.schema_version === 'qbt-auxiliary-attempt/v1'
    && attempt.aux_id === auxId && attempt.generation === generation
  if (!typed) throw fail('attempt entry cannot prove its identity')
  const safe = attempt.status === 'reserved' && !attempt.actor && !attempt.lease_binding
  return safe ? { actor: false, lease: false } : { actor: true, lease: true }
}

function dispatchCoordinates(row) {
  if (!plainObject(row) || !STAGES.has(row.stage) || !KINDS.has(row.unit_kind)) {
    throw fail('dispatch row has an unknown stage, kind, or shape')
  }
  const kind = canonicalKind(row.unit_kind)
  const unitId = assertDispatchUnitId(row.unit_id)
  const generation = assertDispatchGeneration(row.generation)
  if (row.dispatch_identity !== undefined) {
    const stamped = validateDispatchIdentity(row.dispatch_identity)
    if (stamped.kind !== kind || stamped.unit_id !== unitId || stamped.generation !== generation) {
      throw fail('dispatch identity differs from its row')
    }
  }
  return { kind, unitId, generation }
}

async function proveNoBooking(runDir, auxId, generation) {
  const entry = await inspectRunEntry(runDir, ['dispatch', 'stage_pool_requests.json'])
  if (entry.absent) return true
  if (!entry.info.isFile() || entry.info.isSymbolicLink()) throw fail('dispatch ledger is not a regular file')
  const rows = await readJson(entry.path)
  if (!Array.isArray(rows)) throw fail('dispatch ledger must be an array')
  const coordinates = rows.map(dispatchCoordinates)
  return !coordinates.some((row) => row.kind === 'auxiliary'
    && row.unitId === auxId && row.generation === generation)
}

function eventIdentity(event) {
  if (!plainObject(event) || !present(event.kind)) throw fail('event row must have a nonempty kind')
  if (event.kind !== 'object_start') return null
  if (!Number.isInteger(event.attempt) || event.attempt < 1) throw fail('object_start attempt is invalid')
  const legacy = event.unit_kind === undefined && event.stage === 'object_creation'
  if (!legacy && !OBJECT_KINDS.has(event.unit_kind)) throw fail('object_start unit kind is invalid')
  const objectName = event.object_name ?? event.id
  if (!present(objectName)) throw fail('object_start unit id is invalid')
  if (event.id !== undefined && event.object_name !== undefined && event.id !== event.object_name) {
    throw fail('object_start id differs from object_name')
  }
  return { kind: legacy ? null : canonicalKind(event.unit_kind), unitId: objectName,
    generation: event.attempt, legacy }
}

async function proveNoStart(runDir, auxId, generation) {
  const entry = await inspectRunEntry(runDir, ['events.jsonl'])
  if (entry.absent) return true
  if (!entry.info.isFile() || entry.info.isSymbolicLink()) throw fail('event journal is not a regular file')
  const identities = (await readEvents(runDir, { strict: true })).map(eventIdentity).filter(Boolean)
  return !identities.some((row) => row.unitId === auxId
    && (row.legacy || row.kind === 'auxiliary' && row.generation === generation))
}

function bindingIdentity(binding) {
  if (!plainObject(binding)) throw fail('runtime binding is not an object')
  return validateDispatchIdentity({
    kind: binding.kind, unit_id: binding.unit_id, generation: binding.generation,
    dispatch_id: binding.dispatch_id, dispatch_digest: binding.dispatch_digest,
    request_digest: binding.request_digest,
  })
}

async function runtimeNames(runDir) {
  const entry = await inspectRunEntry(runDir, ['dispatch', 'runtime-bindings'])
  if (entry.absent) return []
  if (!entry.info.isDirectory() || entry.info.isSymbolicLink()) throw fail(
    'runtime binding root is not a directory')
  return inspectRuntimeTree(entry.path)
}

async function inspectRuntimeTree(dir) {
  const rows = await Promise.all((await readdir(dir)).map(async (name) => {
    const path = join(dir, name)
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw fail('runtime binding tree contains a symlink')
    if (info.isDirectory()) return inspectRuntimeTree(path)
    if (!info.isFile() || !name.endsWith('.json')) throw fail('runtime binding tree entry is unknown')
    return [path]
  }))
  return rows.flat()
}

async function inspectRuntimeBinding(runDir, path) {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink()) throw fail('runtime binding entry is not a regular file')
  const binding = await readJson(path)
  const identity = bindingIdentity(binding)
  validateRuntimeBinding({ runDir, binding, identity })
  const expected = runtimeBindingPath({ runDir, kind: identity.kind,
    unitId: identity.unit_id, generation: identity.generation })
  if (path !== expected) throw fail('runtime binding path differs from its identity')
  return identity
}

async function proveNoRuntime(runDir, auxId, generation) {
  const identities = await Promise.all((await runtimeNames(runDir))
    .map((path) => inspectRuntimeBinding(runDir, path)))
  return !identities.some((row) => row.kind === 'auxiliary'
    && row.unit_id === auxId && row.generation === generation)
}

export async function proveUncommittedAuxiliaryAbsence(runDir, auxId, generation) {
  const pointer = await inspectRunEntry(runDir, ['exploration', 'commits', `${auxId}.json`])
  const attempt = await inspectAttempt(runDir, auxId, generation)
  const [noBooking, noStart, noRuntime] = await Promise.all([
    proveNoBooking(runDir, auxId, generation), proveNoStart(runDir, auxId, generation),
    proveNoRuntime(runDir, auxId, generation),
  ])
  return Object.freeze({ no_pointer: pointer.absent, no_booking: noBooking,
    no_actor_or_start: !attempt.actor && noStart && noRuntime,
    no_lease: noBooking && !attempt.lease })
}
