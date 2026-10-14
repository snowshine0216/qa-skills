import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { validateDispatchIdentity } from '../dispatch-control/dispatchAttemptIdentity.mjs'
import { assertExistingTerminalPublications } from './auxiliaryUsage.mjs'
import { readReservationRetirement, retireNeverBookedReservation } from './auxiliaryBudgetRetirement.mjs'

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const fail = (detail) => Object.assign(new Error(`AUXILIARY_BUDGET_EXHAUSTED: ${detail}`),
  { code: 'AUXILIARY_BUDGET_EXHAUSTED' })
const attemptRoot = (runDir, id, generation) => join(runDir, 'auxiliary', id, 'attempts', String(generation))
const sameTuple = (left, right) => left.subtype === right.subtype
  && left.reset_epoch === right.reset_epoch && same(left.scope, right.scope)
const outcomes = new Set(['passed', 'failed', 'blocked', 'inconclusive', 'cancelled', 'budget_exhausted'])

async function reservationsFor(runDir, manifest) {
  const root = join(runDir, 'auxiliary', manifest.aux_id, 'attempts')
  const names = await readdir(root).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
  return Promise.all(names.map(async (name) => {
    const generation = Number(name), path = join(root, name, 'attempt.json')
    const attempt = await readJson(path, null)
    if (!Number.isInteger(generation) || generation < 1 || !attempt
        || attempt.schema_version !== 'qbt-auxiliary-attempt/v1'
        || attempt.aux_id !== manifest.aux_id || attempt.generation !== generation
        || !['reserved', 'dispatched'].includes(attempt.status)
        || !Number.isFinite(Date.parse(attempt.deadline))
        || attempt.output_path !== join(root, name, 'result.json')) throw fail('invalid prior reservation')
    const seconds = attempt.budget_provenance?.reserved_active_seconds ?? manifest.budgets.max_active_seconds
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300) throw fail('invalid reserved allowance')
    return { manifest, attempt, path, seconds }
  }))
}

function validMeasurements(result, seconds, deadline) {
  const active = result?.active_seconds, started = Date.parse(result?.started_at), finished = Date.parse(result?.finished_at)
  const usage = result?.usage
  const usageValid = usage === null ? result.usage_provenance === 'unavailable'
    : usage && typeof usage === 'object' && !Array.isArray(usage)
      && ['input_tokens', 'output_tokens', 'usd_estimate'].every((key) => (
        usage[key] === undefined || (Number.isFinite(usage[key]) && usage[key] >= 0)))
  return usageValid && Number.isFinite(started) && Number.isFinite(finished) && finished >= started
    && new Date(started).toISOString() === result.started_at && new Date(finished).toISOString() === result.finished_at
    && (finished <= Date.parse(deadline) || result.outcome === 'budget_exhausted')
    && (active === null ? result.active_seconds_provenance === 'unavailable'
      : Number.isFinite(active) && active >= 0 && active <= seconds && active * 1000 <= finished - started)
}

function exactTerminalResult(manifest, attempt, result, receipt, seconds) {
  const identity = validateDispatchIdentity(receipt?.dispatch_identity)
  return receipt.schema_version === 'qbt-auxiliary-terminal-receipt/v1'
    && receipt.aux_id === manifest.aux_id && receipt.generation === attempt.generation
    && receipt.outcome === result.outcome && receipt.finished_at === result.finished_at
    && receipt.canonical_result_sha256 === sha256Bytes(canonicalLeanJson(result))
    && identity.kind === 'auxiliary' && identity.unit_id === manifest.aux_id
    && identity.generation === attempt.generation && result.schema_version === 'qbt-auxiliary-result/v1'
    && result.run_id === manifest.run_id && result.aux_id === manifest.aux_id
    && result.generation === attempt.generation && result.proposal_digest === manifest.proposal_digest
    && result.source_fingerprint === manifest.source_fingerprint && same(result.scope, manifest.scope)
    && result.reset_epoch === manifest.reset_epoch && outcomes.has(result.outcome) && result.scenario_id === undefined
    && Array.isArray(result.observations) && Array.isArray(result.evidence_refs)
    && validMeasurements(result, seconds, attempt.deadline)
}

async function terminalCharge(runDir, reservation) {
  const { manifest, attempt, seconds } = reservation
  try {
    const root = attemptRoot(runDir, manifest.aux_id, attempt.generation)
    const [result, receipt] = await Promise.all([readJson(attempt.output_path, null),
      readJson(join(root, 'terminal_actor_receipt.json'), null)])
    if (!exactTerminalResult(manifest, attempt, result, receipt, seconds)) return null
    const starts = (await readEvents(runDir)).filter((event) => event.kind === 'object_start'
      && event.unit_kind === 'auxiliary' && event.object_name === manifest.aux_id && event.attempt === attempt.generation)
    if (starts.length !== 1 || starts[0].output_path !== attempt.output_path) return null
    await assertExistingTerminalPublications(runDir, result, receipt, { historical: true })
    return { terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)),
      charged_active_seconds: result.active_seconds ?? seconds }
  } catch { return null }
}

async function inspectReservation(runDir, reservation) {
  const retirement = await readReservationRetirement(runDir, reservation)
  if (retirement) return { ...reservation, retirement, charged: 0 }
  const settlement = await terminalCharge(runDir, reservation)
  const previous = reservation.attempt.budget_settlement
  if (previous && (!settlement || !same(previous, settlement))) throw fail('terminal settlement authority differs')
  if (settlement && !previous) await writeJsonAtomic(reservation.path,
    { ...reservation.attempt, budget_settlement: settlement })
  return { ...reservation, settlement, charged: settlement?.charged_active_seconds ?? reservation.seconds }
}

export async function settleAuxiliaryBudget(runDir, manifest, generation) {
  const reservations = await reservationsFor(runDir, manifest)
  const reservation = reservations.find(({ attempt }) => attempt.generation === generation)
  if (!reservation || !await terminalCharge(runDir, reservation)) return null
  return inspectReservation(runDir, reservation)
}

export async function readAuxiliaryBudget(runDir, frozen, rows, { retireReprobe = false, commitClaim, _afterRetirement } = {}) {
  const manifests = rows.filter((row) => sameTuple(row, frozen))
  const reservations = (await Promise.all(manifests.map((manifest) => reservationsFor(runDir, manifest)))).flat()
  const events = await readEvents(runDir)
  const starts = events.filter((event) => event.kind === 'object_start' && event.unit_kind === 'auxiliary'
    && manifests.some((manifest) => manifest.aux_id === event.object_name))
  if (starts.some((start) => !reservations.some(({ attempt }) => attempt.aux_id === start.object_name
      && attempt.generation === start.attempt))) throw fail('started attempt has no reservation')
  const inspected = await Promise.all(reservations.map((reservation) => inspectReservation(runDir, reservation)))
  if (inspected.some((row) => row.retirement && row.manifest.aux_id === frozen.aux_id)) {
    throw fail('retired preparation cannot be replayed')
  }
  const live = inspected.filter((row) => !row.retirement)
  if (retireReprobe) {
    for (const row of live.filter((row) => !row.settlement)) {
      const retirement = await retireNeverBookedReservation(runDir, row, frozen, commitClaim)
      if (retirement) {
        await _afterRetirement?.(retirement)
        return readAuxiliaryBudget(runDir, frozen, rows, { retireReprobe, commitClaim, _afterRetirement })
      }
    }
  }
  const pending = live.filter((reservation) => !reservation.settlement)
  if (pending.length) {
    const own = pending.find(({ attempt }) => attempt.aux_id === frozen.aux_id)
    if (pending.length !== 1 || !own) throw fail('unresolved reservation is held')
    return { generation: own.attempt.generation, attempt: own.attempt, seconds: own.seconds }
  }
  const remaining = frozen.budgets.max_active_seconds - live.reduce((sum, row) => sum + row.charged, 0)
  if (remaining <= 0 || live.length >= frozen.budgets.max_attempts) throw fail('tuple allowance exhausted')
  return { generation: live.length + 1, attempt: null, seconds: remaining }
}

export async function auxiliaryAttemptBudget(runDir, seconds) {
  const [run, task] = await Promise.all([readJson(join(runDir, 'run.json'), {}),
    readJson(join(runDir, 'task.json'), {})])
  const authorities = [['run.json.deadline', run.deadline], ['run.json.budget_deadline', run.budget_deadline],
    ['task.json.deadline', task.deadline], ['task.json.budget_deadline', task.budget_deadline]]
    .filter(([, value]) => Number.isFinite(Date.parse(value)))
    .map(([source, value]) => ({ source, deadline: new Date(Date.parse(value)).toISOString() }))
    .sort((left, right) => Date.parse(left.deadline) - Date.parse(right.deadline))
  const deadline = new Date(Date.now() + seconds * 1000).toISOString(), authority = authorities[0]
  if (authority && Date.parse(authority.deadline) <= Date.now()) throw fail('overall deadline expired')
  return { deadline: authority && Date.parse(authority.deadline) < Date.parse(deadline)
    ? authority.deadline : deadline, overall: authority ?? 'unavailable' }
}
