import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRecordedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'

const ledgerPath = (runDir) => join(runDir, 'dispatch', 'stage_pool_requests.json')
const protocolKind = (kind) => ({ standalone: 'standalone_file', strategy_object: 'object' }[kind] ?? kind)
const keyOf = (record) => (
  `${record.stage}::${protocolKind(record.unit_kind)}::${record.unit_id}::${record.generation}`
)

function evidenceOf(record) {
  const {
    dispatch_identity, runtime_binding_path, termination_request_path, termination_receipt_path,
  } = record
  return { dispatch_identity, runtime_binding_path, termination_request_path, termination_receipt_path }
}

function assertReplayMatches(current, addition) {
  const currentEvidence = evidenceOf(current)
  const additionEvidence = evidenceOf(addition)
  const legacyExact = !currentEvidence.dispatch_identity && !additionEvidence.dispatch_identity
    && canonicalLeanJson(current) === canonicalLeanJson(addition)
  if (legacyExact || canonicalLeanJson(currentEvidence) === canonicalLeanJson(additionEvidence)) return
  const error = new Error(`STAGE_DISPATCH_CONFLICT: ${keyOf(addition)} evidence differs`)
  error.code = 'STAGE_DISPATCH_CONFLICT'
  throw error
}

export async function readStageDispatches(runDir, stage) {
  const records = await readJson(ledgerPath(runDir), [])
  return records.filter((record) => record.stage === stage)
}

async function recordStageDispatchesLocked(runDir, additions) {
  const path = ledgerPath(runDir)
  const current = await readJson(path, [])
  const byKey = new Map(current.map((record) => [keyOf(record), record]))
  for (const record of additions) {
    const key = keyOf(record)
    const existing = byKey.get(key)
    if (existing) assertReplayMatches(existing, record)
    else byKey.set(key, { ...record })
  }
  const next = [...byKey.values()]
  await mkdir(dirname(path), { recursive: true })
  await writeJsonAtomic(path, next)
  return next
}

export async function recordStageDispatches(runDir, additions, { commitClaim } = {}) {
  return withCommitLock(runDir, () => recordStageDispatchesLocked(runDir, additions), { claim: commitClaim })
}

export async function resolveUnitSessionOwnerDir({
  runDir, kind, unitId, generation, suppliedSessionOwnerDir,
}) {
  const records = await readJson(ledgerPath(runDir), [])
  const stageMatches = records.filter((record) => (
    protocolKind(record.unit_kind) === protocolKind(kind)
      && record.unit_id === unitId && record.generation === generation
  ))
  const prepared = kind === 'scenario'
    ? await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
    : null
  const preparedMatches = Array.isArray(prepared?.requests)
    ? prepared.requests.filter((request) => (
        request.unit_id === unitId && request.generation === generation
      )).map((request) => ({ ...request, session_owner_dir: prepared.session_owner_dir }))
    : []
  return resolveRecordedSessionOwnerDir(
    [...stageMatches, ...preparedMatches], suppliedSessionOwnerDir,
    `${kind} ${unitId} generation ${generation} commit`,
  )
}
