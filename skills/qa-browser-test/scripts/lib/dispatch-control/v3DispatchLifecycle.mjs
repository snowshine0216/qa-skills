import { mkdir, utimes } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import {
  advanceRecordedStageLifecycle, captureRecordedStageLifecycle, finalizeRecordedStageLifecycle,
} from './recordedStageLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageState.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'
import { commitAuxiliaryResult } from '../execution-control/auxiliaryCommit.mjs'
import { assertKnownAuxiliary } from '../execution-control/auxiliaryLifecycle.mjs'
import { readActionBudget } from '../exploration/actionBudget.mjs'
import { runtimeBindingPath, terminationReceiptPath,
  terminationRequestPath } from './runtimeTerminationContract.mjs'

const auxiliaryValidation = (result) => ({
  valid: result?.schema_version === 'qbt-auxiliary-result/v1',
})

async function commitRecorded(runDir, record, sessionOwnerDir,
  commitAuxiliary = commitAuxiliaryResult) {
  if (record.unit_kind === 'auxiliary') {
    return commitAuxiliary({ runDir, auxId: record.unit_id, generation: record.generation,
      resultFile: record.output_path, sessionOwnerDir })
  }
  return defaultCommit({ runDir, kind: 'scenario', unitId: record.unit_id,
    attempt: record.generation, generation: record.generation,
    parallel: true, outputPath: record.output_path, sessionOwnerDir })
}

async function exhaustedAuxiliary(runDir, record, completedAt, sessionOwnerDir, commitAuxiliary) {
  const manifest = await assertKnownAuxiliary(runDir, record.unit_id)
  await writeSynthetic(record.output_path, {
    schema_version: 'qbt-auxiliary-result/v1', run_id: manifest.run_id, aux_id: record.unit_id,
    generation: record.generation, proposal_digest: manifest.proposal_digest, scope: manifest.scope,
    reset_epoch: manifest.reset_epoch, outcome: 'budget_exhausted', observations: [],
    evidence_refs: [], started_at: completedAt, finished_at: completedAt, active_seconds: null,
    active_seconds_provenance: 'unavailable', usage: null, usage_provenance: 'unavailable',
  }, completedAt)
  return commitRecorded(runDir, record, sessionOwnerDir, commitAuxiliary)
}

const routeRef = (record, sequence) => `auxiliary/${record.unit_id}/attempts/` +
  `${record.generation}/actions/action-${sequence}.json.route-receipt.json`
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
async function terminationSnapshots(runDir, record, authority) {
  const coordinates = { runDir, kind: authority.dispatch_identity.kind,
    unitId: record.unit_id, generation: record.generation }
  const sources = [runtimeBindingPath(coordinates), terminationRequestPath(coordinates),
    terminationReceiptPath(coordinates)]
  const values = await Promise.all(sources.map((path) => readJson(path, null)))
  const exact = same(values[0], authority.runtime_binding)
    && same(values[1], authority.termination_request)
    && sha256Bytes(canonicalLeanJson(values[2])) === authority.terminal_actor_receipt.receipt_digest
  if (!exact) throw Object.assign(new Error('EXPLORATION_TERMINATION_EVIDENCE_INVALID'),
    { code: 'EXPLORATION_TERMINATION_EVIDENCE_INVALID' })
  const root = join(runDir, 'auxiliary', record.unit_id, 'attempts', String(record.generation),
    'evidence', 'termination')
  const names = ['runtime-binding.json', 'termination-request.json', 'termination-receipt.json']
  const paths = names.map((name) => join(root, name))
  await Promise.all(paths.map((path, index) => writeJsonAtomic(path, values[index])))
  return paths.map((path) => relative(runDir, path))
}
async function cancelledExploration(runDir, record, authority, sessionOwnerDir, commitAuxiliary) {
  if (authority?.schema_version !== 'qbt-exploration-termination-authority/v1') {
    throw Object.assign(new Error('EXPLORATION_TERMINATION_AUTHORITY_INVALID'),
      { code: 'EXPLORATION_TERMINATION_AUTHORITY_INVALID' })
  }
  const auxiliary = authority.publication.auxiliary
  const budget = await readActionBudget(runDir, record.unit_id, record.generation)
  const evidenceRefs = await terminationSnapshots(runDir, record, authority)
  await writeSynthetic(record.output_path, {
    schema_version: 'qbt-auxiliary-result/v1', run_id: auxiliary.run_id,
    aux_id: auxiliary.aux_id, generation: record.generation,
    proposal_digest: auxiliary.proposal_digest, source_fingerprint: auxiliary.source_fingerprint,
    scope: auxiliary.scope, reset_epoch: auxiliary.reset_epoch, outcome: 'cancelled',
    observations: [{ kind: 'confirmed_termination',
      dispatch_digest: authority.dispatch_identity.dispatch_digest,
      request_digest: authority.termination_request_digest,
      receipt_digest: authority.terminal_actor_receipt.receipt_digest,
      outcome: authority.outcome, completed_at: authority.completed_at }],
    evidence_refs: evidenceRefs, started_at: record.dispatched_at,
    finished_at: authority.completed_at, active_seconds: null,
    active_seconds_provenance: 'unavailable', usage: null,
    usage_provenance: 'unavailable', planned_credit: false,
    action_receipt_refs: (budget?.permits ?? []).map((permit) => routeRef(record, permit.sequence)),
  }, authority.completed_at)
  return commitRecorded(runDir, record, sessionOwnerDir, commitAuxiliary)
}

async function writeSynthetic(path, result, completedAt) {
  await mkdir(dirname(path), { recursive: true })
  await writeJsonAtomic(path, result)
  const instant = new Date(completedAt)
  await utimes(path, instant, instant)
}

async function defaultCommit(input) {
  const { commitUnit } = await import('../unit-commit/atomicUnitCommit.mjs')
  return commitUnit(input)
}

async function advanceScenarioDispatchLifecycle({
  runDir, observedAt = new Date().toISOString(), records, events,
  close = closeAndVerifyGone, commit = defaultCommit, sessionOwnerDir, ledgerStage,
  lifecyclePhase = 'complete', capturedOutcome, receipts = [],
  commitAuxiliary = commitAuxiliaryResult,
} = {}) {
  const sourceRecords = records ?? await readStageDispatches(runDir, ledgerStage)
  const sourceEvents = events ?? await readEvents(runDir)
  for (const record of activeStageDispatchRecords(sourceRecords, sourceEvents)) {
    assertManagedRequestOutputPath(runDir,
      record.unit_kind === 'auxiliary' ? 'auxiliary' : 'scenario', record)
  }
  const onValid = (record) => record.unit_kind === 'auxiliary'
    ? commitRecorded(runDir, record, sessionOwnerDir, commitAuxiliary)
    : commit({ runDir, kind: 'scenario', unitId: record.unit_id,
      attempt: record.generation, generation: record.generation,
      parallel: true, outputPath: record.output_path, sessionOwnerDir })
  const onExhausted = async (record, syntheticResult, completedAt, terminationAuthority) => {
    if (record.unit_kind === 'auxiliary') {
      return terminationAuthority
        ? cancelledExploration(runDir, record, terminationAuthority,
          sessionOwnerDir, commitAuxiliary)
        : exhaustedAuxiliary(runDir, record, completedAt, sessionOwnerDir, commitAuxiliary)
    }
    await writeSynthetic(record.output_path, syntheticResult, completedAt)
    return onValid(record)
  }
  const lifecycleInput = {
    runDir, records: sourceRecords, events: sourceEvents, observedAt, sessionOwnerDir,
    observationOptions: (record) => ({ validate: record.unit_kind === 'auxiliary'
      ? auxiliaryValidation : (result) => assessCommitResult(result, 'scenario') }),
    close, onValid, onExhausted,
  }
  if (lifecyclePhase === 'capture') return captureRecordedStageLifecycle(lifecycleInput)
  if (lifecyclePhase === 'finalize') return finalizeRecordedStageLifecycle({
    ...lifecycleInput, capturedOutcome, receipts,
  })
  return advanceRecordedStageLifecycle(lifecycleInput)
}

export function advanceV3DispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution_v3' })
}

export function advanceClassicDispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution' })
}
