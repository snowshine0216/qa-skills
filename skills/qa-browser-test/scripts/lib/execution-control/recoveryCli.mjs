import { realpath } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { appendControllerEvent, readControllerEvents } from './controllerRepository.mjs'
import { blockerId } from './scopedAdmission.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { recoverV3Document } from './v3Recovery.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchAuxiliaryWork } from './auxiliaryLifecycle.mjs'
import { auxiliaryProposalDigest } from './auxiliaryIdentity.mjs'
import { latestBlockerRequestResolution } from './auxiliaryWork.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'

const output = (value) => { console.log(JSON.stringify(value)); return value }

function resolutionRequestId({ blockerId: id, evidenceRef, requestIndex }) {
  return `resolution-${sha256Bytes(canonicalLeanJson({
    blocker_id: id, evidence_ref: evidenceRef, request_index: requestIndex,
  }))}`
}

export async function recordBlockerResolutionCli(opts) {
  if (!opts.blockerId || !opts.evidenceFile) throw new Error('BLOCKER_RESOLUTION_INPUT_REQUIRED')
  return withCommitLock(opts.runDir, async (commitClaim) => {
    const root = await realpath(opts.runDir)
    const evidence = await realpath(opts.evidenceFile)
    const rel = relative(root, evidence)
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('BLOCKER_EVIDENCE_OUTSIDE_RUN')
    const events = await readControllerEvents(opts.runDir)
    const source = events.find((event) => event.blocker_candidate && blockerId({
      runId: event.run_id, scope: event.blocker_candidate.scope,
      prerequisiteId: event.blocker_candidate.prerequisite_id,
      resetEpoch: event.blocker_candidate.reset_epoch,
    }) === opts.blockerId)
    if (!source) throw new Error('BLOCKER_ID_UNKNOWN')
    const requestId = resolutionRequestId({ blockerId: opts.blockerId, evidenceRef: rel,
      requestIndex: events.filter((row) => row.type === 'blocker_resolution_requested').length + 1 })
    const envelope = {
      schema_version: 'qbt-auxiliary/v1', run_id: source.run_id, subtype: 'reprobe',
      scope: source.blocker_candidate.scope, reset_epoch: source.blocker_candidate.reset_epoch,
      parent_planned_ids: [source.unit_id],
      body: { blocker_id: opts.blockerId, request_id: requestId,
        steps: source.blocker_candidate.reprobe_steps ?? ['Verify prerequisite'],
        oracle: source.blocker_candidate.oracle ?? { kind: 'prerequisite_ready', expected: true },
        required_evidence: [rel], reset_recipe: source.blocker_candidate.reset_recipe ?? [] },
      budgets: { max_active_seconds: 300, max_attempts: 2 },
      lease_requirements: source.blocker_candidate.lease_requirements ?? {},
    }
    const auxiliary = await dispatchAuxiliaryWork(opts.runDir, {
      ...envelope, proposal_digest: auxiliaryProposalDigest(envelope),
    })
    await appendControllerEvent(opts.runDir, {
      schema_version: 'qbt-controller-event/v1', type: 'blocker_resolution_requested',
      blocker_id: opts.blockerId, request_id: requestId, scope: source.blocker_candidate.scope,
      reset_epoch: source.blocker_candidate.reset_epoch, evidence_ref: rel,
      observed_at: new Date().toISOString(),
    }, { commitClaim })
    return output({ status: 'reprobe_requested', blocker_id: opts.blockerId,
      request_id: requestId, auxiliary })
  })
}

export async function resumeAffectedCli(opts) {
  if (!opts.blockerId) throw new Error('BLOCKER_ID_REQUIRED')
  return withCommitLock(opts.runDir, async (commitClaim) => {
    const events = await readControllerEvents(opts.runDir)
    const source = events.find((event) => {
      const candidate = event.blocker_candidate
      if (!candidate) return false
      const id = candidate.blocker_id ?? blockerId({ runId: event.run_id, scope: candidate.scope,
        prerequisiteId: candidate.prerequisite_id, resetEpoch: candidate.reset_epoch })
      return id === opts.blockerId
    })
    const resolved = source ? latestBlockerRequestResolution(events, {
      blocker_id: opts.blockerId, scope: source.blocker_candidate.scope,
      reset_epoch: source.blocker_candidate.reset_epoch,
    }).resolution : null
    if (!resolved) throw new Error('BLOCKER_REPROBE_REQUIRED')
    const journalPath = join(opts.runDir, 'coverage_v3_unit_journal.json')
    const journal = await readJson(journalPath, null)
    if (journal) await writeJsonAtomic(journalPath, recoverV3Document(journal, resolved))
    const recorded = events.some((event) => event.type === 'pause_cause_resolved'
      && event.blocker_id === opts.blockerId && event.aux_id === resolved.aux_id
      && event.generation === resolved.generation)
    if (!recorded) await appendControllerEvent(opts.runDir, { type: 'pause_cause_resolved',
      blocker_id: opts.blockerId, scope: resolved.scope, reset_epoch: resolved.reset_epoch,
      aux_id: resolved.aux_id, generation: resolved.generation,
      evidence_refs: resolved.evidence_refs ?? [] }, { commitClaim })
    return output({ status: 'released', blocker_id: opts.blockerId })
  })
}
