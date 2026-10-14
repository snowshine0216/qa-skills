import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { deriveDurationMs } from '../run-reporting/usageTiming.mjs'
import { readEvents } from './eventsLogger.mjs'
import { attemptDir, objectContainerDir, scenarioContainerDir } from './unitContainer.mjs'

const SCHEMA = 'qbt-planned-active-receipt/v1'
const DIGEST = /^[a-f0-9]{64}$/
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })

const paths = ({ runDir, kind, unitId, generation }) => {
  const dir = attemptDir(runDir, kind, unitId, generation)
  return { result: join(dir, 'committed_result.json'), receipt: join(dir, 'planned_active_receipt.json') }
}
const containerDir = (runDir, kind, unitId) => kind === 'object'
  ? objectContainerDir(runDir, unitId) : scenarioContainerDir(runDir, unitId)

async function writeImmutable(path, bytes, code) {
  const prior = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (prior !== null) {
    if (prior !== bytes) throw fail(code, `${path} already contains different bytes`)
    return
  }
  await mkdir(dirname(path), { recursive: true })
  await writeFileAtomic(path, bytes)
  if (await readFile(path, 'utf8') !== bytes) throw fail(code, `${path} changed while publishing`)
}

export async function freezePlannedResult(input) {
  if (!['scenario', 'object'].includes(input.kind) || !input.result || typeof input.result !== 'object') {
    throw fail('PLANNED_RESULT_INVALID', 'a planned scenario or object result is required')
  }
  const path = paths(input).result
  const bytes = canonicalLeanJson(input.result)
  await writeImmutable(path, bytes, 'PLANNED_RESULT_CONFLICT')
  return Object.freeze({ path, result: structuredClone(input.result),
    resultDigest: sha256Bytes(bytes) })
}

const terminalKind = (kind) => kind === 'object' ? 'object_end' : 'scenario_end'
const eventUnitId = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const terminalMatchesKind = (event, kind) => event.kind === terminalKind(kind)
  && (kind !== 'object' || (event.unit_kind ?? 'object') === 'object')
export async function readExactTerminalEvent(input) {
  const matches = (await readEvents(input.runDir, { strict: true })).filter((event) => (
    terminalMatchesKind(event, input.kind) && eventUnitId(event) === input.unitId
      && event.attempt === input.generation
  ))
  const event = matches.length === 1 ? matches[0] : null
  if (!event || event.canonical_result_sha256 !== input.resultDigest) {
    throw fail('PLANNED_TERMINAL_EVENT_INVALID',
      'one exact digest-bearing terminal event is required')
  }
  return Object.freeze(structuredClone(event))
}

const timingFor = (result, meta) => {
  const duration = deriveDurationMs(result)
  if (duration !== null) return { timing_source: 'executor_span', duration_ms: duration }
  const source = typeof meta?.timing_source === 'string' && meta.timing_source !== 'executor_span'
    ? meta.timing_source : 'unavailable'
  return { timing_source: source, duration_ms: 0 }
}
const receiptBody = (input) => ({
  schema_version: SCHEMA, kind: input.kind, unit_id: input.unitId,
  generation: input.generation, frozen_result_sha256: input.resultDigest,
  terminal_event_sha256: sha256Bytes(canonicalLeanJson(input.terminalEvent)),
  ...timingFor(input.frozenResult, input.meta),
})

export function validatePlannedActiveReceipt(receipt, expected = {}) {
  const { receipt_digest: receiptDigest, ...body } = receipt ?? {}
  const duration = Number.isFinite(receipt?.duration_ms) && receipt.duration_ms >= 0
  const valid = receipt?.schema_version === SCHEMA && ['scenario', 'object'].includes(receipt.kind)
    && typeof receipt.unit_id === 'string' && Number.isInteger(receipt.generation)
    && receipt.generation >= 1 && DIGEST.test(receipt.frozen_result_sha256 ?? '')
    && DIGEST.test(receipt.terminal_event_sha256 ?? '') && typeof receipt.timing_source === 'string'
    && duration && receiptDigest === sha256Bytes(canonicalLeanJson(body))
    && (!expected.kind || receipt.kind === expected.kind)
    && (!expected.unitId || receipt.unit_id === expected.unitId)
    && (!expected.generation || receipt.generation === expected.generation)
    && (!(expected.receiptDigest ?? expected.expectedReceiptDigest)
      || receiptDigest === (expected.receiptDigest ?? expected.expectedReceiptDigest))
  if (!valid) throw fail('PLANNED_ACTIVE_RECEIPT_INVALID', 'receipt identity or digest is invalid')
  return Object.freeze(structuredClone(receipt))
}

export async function commitPlannedActiveReceipt(input) {
  const body = receiptBody(input)
  const receipt = { ...body, receipt_digest: sha256Bytes(canonicalLeanJson(body)) }
  validatePlannedActiveReceipt(receipt, input)
  await writeImmutable(paths(input).receipt, canonicalLeanJson(receipt),
    'PLANNED_ACTIVE_RECEIPT_CONFLICT')
  return Object.freeze(receipt)
}

async function readFrozen(input) {
  const path = paths(input).result
  const bytes = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (bytes === null) return null
  let result
  try { result = JSON.parse(bytes) } catch {
    throw fail('PLANNED_RESULT_INVALID', `${path} is not JSON`)
  }
  return { result, resultDigest: sha256Bytes(bytes) }
}

export async function readVerifiedPlannedReceipt(input) {
  const frozen = await readFrozen(input)
  const receipt = await readJson(paths(input).receipt, null)
  if (!frozen || !receipt) throw fail('PLANNED_ACTIVE_RECEIPT_INVALID', 'frozen result or receipt is absent')
  const terminalEvent = await readExactTerminalEvent({ ...input, resultDigest: frozen.resultDigest })
  const valid = validatePlannedActiveReceipt(receipt, input)
  const expected = receiptBody({ ...input, frozenResult: frozen.result,
    resultDigest: frozen.resultDigest, terminalEvent, meta: { timing_source: valid.timing_source } })
  const { receipt_digest: _, ...actual } = valid
  if (canonicalLeanJson(expected) !== canonicalLeanJson(actual)) {
    throw fail('PLANNED_ACTIVE_RECEIPT_INVALID', 'receipt differs from result or terminal event')
  }
  return valid
}

async function assertMissingFrozenResultIsLegacy(input) {
  const terminal = (await readEvents(input.runDir, { strict: true })).filter((event) => (
    terminalMatchesKind(event, input.kind) && eventUnitId(event) === input.unitId
      && event.attempt === input.generation
  ))
  if (terminal.some((event) => DIGEST.test(event.canonical_result_sha256 ?? ''))) {
    throw fail('PLANNED_RESULT_REPAIR_UNPROVEN',
      'digest-bearing terminal event has no frozen committed result')
  }
}

export async function readOrRepairPlannedReceipt(input) {
  const existing = await readJson(paths(input).receipt, null)
  if (existing) return readVerifiedPlannedReceipt(input)
  const frozen = await readFrozen(input)
  if (!frozen) {
    await assertMissingFrozenResultIsLegacy(input)
    return null
  }
  const terminalEvent = await readExactTerminalEvent({ ...input, resultDigest: frozen.resultDigest })
  const meta = await readJson(join(containerDir(input.runDir, input.kind, input.unitId), 'meta.json'), null)
  if (deriveDurationMs(frozen.result) === null && meta?.attempt !== input.generation) {
    throw fail('PLANNED_ACTIVE_RECEIPT_REPAIR_UNPROVEN', 'generation-scoped timing is unavailable')
  }
  return commitPlannedActiveReceipt({ ...input, frozenResult: frozen.result,
    resultDigest: frozen.resultDigest, terminalEvent, meta })
}
