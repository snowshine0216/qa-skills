import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { readOrRepairPlannedReceipt,
  readVerifiedPlannedReceipt } from '../unit-commit/plannedActiveReceipt.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { legacyReservationPointerValid,
  strictIsoTimestampMs } from '../run-reporting/usageTiming.mjs'

const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const digest = (value) => sha256Bytes(canonicalLeanJson(value))

async function readDocument(path, required = false) {
  const bytes = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT' && !required) return null
    throw error
  })
  if (bytes === null) return { value: {}, contentDigest: null }
  try { return { value: JSON.parse(bytes), contentDigest: sha256Bytes(bytes) } } catch {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', `${path} is not valid JSON`)
  }
}

function normalizedDeadlines(run, task) {
  const projection = {}
  for (const [source, value] of [
    ['run.budget_deadline', run.budget_deadline], ['run.deadline', run.deadline],
    ['task.budget_deadline', task.budget_deadline], ['task.deadline', task.deadline],
  ]) {
    if (value === undefined) { projection[source] = null; continue }
    if (strictIsoTimestampMs(value) === null) {
      throw fail('ACTION_BUDGET_DEADLINE_INVALID', `${source} must be a strict ISO timestamp with timezone`)
    }
    projection[source] = value
  }
  return projection
}

function earliestDeadline(normalized) {
  const entries = Object.entries(normalized).filter(([, value]) => value !== null)
    .sort(([leftName, left], [rightName, right]) => (
      strictIsoTimestampMs(left) - strictIsoTimestampMs(right) || leftName.localeCompare(rightName)
    ))
  return entries.length ? { source: entries[0][0], value: entries[0][1] } : null
}

const unitId = (unit) => typeof unit === 'string' ? unit : unit?.id ?? unit?.unit_id
function scenarioIds(manifest) {
  return [...(manifest.execution_units ?? []), ...(manifest.units ?? [])]
    .map(unitId).filter((id) => typeof id === 'string' && id)
}

async function objectIds(runDir) {
  const manifest = await readObjectsManifest(runDir).catch((error) => {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  })
  if (!manifest) return []
  return [...(manifest.strategy_objects ?? [])].map((entry) => entry.name)
    .concat((manifest.objects ?? []).map((entry) => entry.id))
    .filter((id) => typeof id === 'string' && id)
}

async function authorityBase(runDir) {
  const committed = await readCommittedExecutionPolicy(runDir)
  if (!committed || committed.pointer.status !== 'committed') {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', 'a committed execution policy is required')
  }
  const [manifestDoc, runDoc, taskDoc] = await Promise.all([
    readDocument(join(runDir, 'coverage_execution_manifest.json'), true),
    readDocument(join(runDir, 'run.json'), true), readDocument(join(runDir, 'task.json')),
  ])
  if (digest(manifestDoc.value) !== committed.policy.manifest_digest) {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', 'manifest differs from the committed policy')
  }
  const normalized = normalizedDeadlines(runDoc.value, taskDoc.value)
  const members = [
    ...scenarioIds(manifestDoc.value).map((id) => ({ kind: 'scenario', unitId: id })),
    ...(await objectIds(runDir)).map((id) => ({ kind: 'object', unitId: id })),
  ].sort((left, right) => `${left.kind}:${left.unitId}`.localeCompare(`${right.kind}:${right.unitId}`))
  const sortedPlannedUnitIds = [...new Set(members.map((member) => (
    `${member.kind}:${member.unitId}`
  )))]
  if (members.length !== sortedPlannedUnitIds.length) {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', 'planned membership contains duplicate identities')
  }
  return { policyDigest: committed.pointer.policy_digest, runId: committed.policy.run_id,
    planDigest: committed.policy.plan_digest, manifestDigest: committed.policy.manifest_digest,
    members, sortedPlannedUnitIds,
    overallDeadline: earliestDeadline(normalized), deadlineSources: {
      run_sha256: runDoc.contentDigest, task_sha256: taskDoc.contentDigest, normalized,
    } }
}

async function generations(runDir, member, events) {
  const names = await readdir(join(runDir, member.kind === 'object' ? 'objects' : 'scenarios',
    member.unitId, 'attempts')).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
  const fromEvents = events.filter((event) => (event.id ?? event.scenario_id ?? event.object_name) === member.unitId
    && (member.kind === 'scenario' ? event.kind === 'scenario_end'
      : event.kind === 'object_end' && (event.unit_kind ?? 'object') === 'object'))
    .map((event) => event.attempt).filter((attempt) => Number.isInteger(attempt) && attempt >= 1)
  return [...new Set([...names.filter((name) => /^[1-9]\d*$/.test(name)).map(Number),
    ...fromEvents])].sort((a, b) => a - b)
}

const refOf = (receipt) => ({ kind: receipt.kind, unit_id: receipt.unit_id,
  generation: receipt.generation, receipt_digest: receipt.receipt_digest })
const sourceDigest = (base, refs) => digest({ policy_digest: base.policyDigest,
  manifest_digest: base.manifestDigest, sorted_planned_unit_ids: base.sortedPlannedUnitIds,
  planned_receipt_refs: refs })

async function measuredReceipts(runDir, base) {
  const receipts = [], events = await readEvents(runDir, { strict: true })
  for (const member of base.members) {
    for (const generation of await generations(runDir, member, events)) {
      const receipt = await readOrRepairPlannedReceipt({ runDir, ...member, generation })
      if (receipt) receipts.push(receipt)
    }
  }
  return receipts.sort((left, right) => (
    `${left.kind}:${left.unit_id}:${left.generation}`
      .localeCompare(`${right.kind}:${right.unit_id}:${right.generation}`)
  ))
}

export async function readReservationBudgetSource({ runDir }) {
  const base = await authorityBase(runDir)
  const receipts = await measuredReceipts(runDir, base)
  const plannedReceiptRefs = receipts.map(refOf)
  const measurementAt = new Date().toISOString()
  if (!Number.isFinite(Date.parse(measurementAt))) {
    throw fail('ACTION_BUDGET_CLOCK_INVALID', 'host time is unavailable')
  }
  const remaining = base.overallDeadline === null ? null : Math.max(0,
    Math.floor((Date.parse(base.overallDeadline.value) - Date.parse(measurementAt)) / 1000))
  return Object.freeze({ plannedActiveSeconds: receipts.filter((receipt) => (
    receipt.timing_source === 'executor_span'
  )).reduce((total, receipt) => total + receipt.duration_ms / 1000, 0),
  plannedSourceDigest: sourceDigest(base, plannedReceiptRefs), plannedReceiptRefs,
  overallDeadline: base.overallDeadline, deadlineSources: base.deadlineSources,
  measurementAt, overallRemainingSeconds: remaining })
}

async function assertLegacyPointer(runDir, state, base) {
  if (!SAFE_ID.test(state?.aux_id ?? '')) throw fail(
    'ACTION_BUDGET_LEGACY_POINTER_INVALID', 'legacy auxiliary identity is invalid')
  const pointerDoc = await readDocument(join(runDir, 'exploration', 'commits', `${state.aux_id}.json`))
  if (pointerDoc.contentDigest === null) throw fail(
    'ACTION_BUDGET_LEGACY_UNPOINTED', 'legacy reservation needs an exact published pointer')
  const pointer = pointerDoc.value
  const [charterDoc, auxiliaryDoc] = await Promise.all([
    readDocument(join(runDir, 'exploration', 'charters', `${state.aux_id}.json`)),
    readDocument(join(runDir, 'auxiliary', state.aux_id, 'manifest.json')),
  ])
  const charter = charterDoc.value, auxiliary = auxiliaryDoc.value
  if (!legacyReservationPointerValid({ pointer, charter, auxiliary, state, authority: base })) throw fail('ACTION_BUDGET_LEGACY_POINTER_INVALID',
    'legacy pointer or prepared content is not authoritative')
}

export async function validateReservationBudgetSource({ runDir, state }) {
  if (state?.authority_version === undefined) {
    const base = await authorityBase(runDir)
    await assertLegacyPointer(runDir, state, base)
    const live = base.overallDeadline?.value
    const effective = live && strictIsoTimestampMs(live) < strictIsoTimestampMs(state.deadline)
      ? live : state.deadline
    return Object.freeze({ effective_deadline: effective, live_deadline: base.overallDeadline })
  }
  if (state.authority_version !== 2 || !Array.isArray(state.planned_receipt_refs)) {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', 'a v2 reservation is required')
  }
  const base = await authorityBase(runDir)
  const members = new Set(base.sortedPlannedUnitIds)
  for (const ref of state.planned_receipt_refs) {
    if (!members.has(`${ref.kind}:${ref.unit_id}`)) {
      throw fail('ACTION_BUDGET_SOURCE_INVALID', 'a referenced receipt is no longer planned')
    }
    await readVerifiedPlannedReceipt({ runDir, kind: ref.kind, unitId: ref.unit_id,
      generation: ref.generation, expectedReceiptDigest: ref.receipt_digest })
  }
  if (sourceDigest(base, state.planned_receipt_refs) !== state.planned_source_digest) {
    throw fail('ACTION_BUDGET_SOURCE_INVALID', 'planned authority differs from reservation')
  }
  const live = base.overallDeadline?.value
  const effective = live && strictIsoTimestampMs(live) < strictIsoTimestampMs(state.deadline)
    ? live : state.deadline
  return Object.freeze({ effective_deadline: effective, live_deadline: base.overallDeadline })
}
