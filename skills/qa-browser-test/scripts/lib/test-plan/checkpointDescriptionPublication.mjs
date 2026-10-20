// I/O: frozen authoring settlement and release; publisher keeps its independent owner fence.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readEvents, appendEvent } from '../unit-commit/eventsLogger.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { loadState, saveState } from '../run-context/workflowState.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration, recoverCheckpointGeneration } from '../progress-tracking/presentationPublication.mjs'
import { checkpointError, checkpointPresentationSha256 } from './checkpointPresentation.mjs'
import { stageDescriptionCandidate } from './checkpointDescriptionCandidate.mjs'
const generationPath = (runDir, waveId) => join(runDir, '.staging/checkpoint-descriptions/generations', waveId)
export const descriptionWaveId = (packets) => sha256Bytes(canonicalLeanJson(packets.map((p) => p.id)))
const fault = (opts, point) => { if (opts.checkpointAuthoringFaultPoint === point) throw checkpointError('CHECKPOINT_AUTHORING_FAULT', { point }) }
export async function pendingDescriptionSettlement(runDir) {
  const events = await readEvents(runDir, { strict: true })
  return events.findLast((e) => e.kind === 'checkpoint_description_settled'
    && !events.some((done) => done.kind === 'checkpoint_description_published' && done.wave_id === e.wave_id))
}
async function releaseOwnedWave(runDir, intent) {
  return withCommitLock(runDir, async () => {
    const state = await loadState(runDir)
    const stage = state.task.stages.test_plan
    if (!['in_progress', 'pending'].includes(stage.status) || stage.checkpoint_description_wave_id !== intent.wave_id
      || Object.entries(state.task.stages).some(([key, value]) => key !== 'test_plan' && value.status === 'in_progress')) throw checkpointError('CHECKPOINT_MIGRATION_BUSY')
    if (await checkpointGenerationFingerprint(join(runDir, 'test_progress')) !== intent.base_generation) throw checkpointError('CHECKPOINT_GENERATION_STALE')
    const events = await readEvents(runDir, { strict: true })
    if (!intent.outputs.every((p) => events.some((e) => e.kind === 'checkpoint_description_dispatched' && e.packet_id === p.packet_id && e.wave_id === intent.wave_id))) throw checkpointError('CHECKPOINT_MIGRATION_BUSY')
    if (!events.some((e) => e.kind === 'checkpoint_description_settled' && e.wave_id === intent.wave_id)) await appendEvent(runDir, intent, { locked: true })
    await saveState({ ...state, task: { ...state.task, stages: { ...state.task.stages, test_plan: { ...stage, status: 'pending', completed_at: null } } } })
  })
}
export async function freezeDescriptionSettlement(runDir, authored, progress, context, requestIds, expectedBaseGeneration) {
  if (await checkpointGenerationFingerprint(join(runDir, 'test_progress')) !== expectedBaseGeneration) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  const waveId = descriptionWaveId(authored.settled.map((s) => s.packet))
  const path = generationPath(runDir, waveId)
  await stageDescriptionCandidate(path, progress, context)
  const intent = { kind: 'checkpoint_description_settled', stage: 'test_plan', id: waveId, attempt: 1, wave_id: waveId,
    base_generation: expectedBaseGeneration,
    candidate_generation: await checkpointGenerationFingerprint(path), source_plan_sha256: context.sourcePlanSha256,
    coverage_manifest_content_hash: context.coverageManifest.content_hash,
    checkpoint_presentation_sha256: checkpointPresentationSha256(context.checkpointPresentation), request_ids: requestIds,
    outputs: authored.settled.map((s) => ({ packet_id: s.packet.id, sha256: s.sha256 })) }
  await releaseOwnedWave(runDir, intent)
  return intent
}
export async function publishDescriptionSettlement(runDir, intent, baseContext, opts) {
  const path = generationPath(runDir, intent.wave_id)
  const presentation = JSON.parse(await readFile(join(path, 'checkpoints.json'), 'utf8'))
  const context = { ...baseContext, checkpointPresentation: presentation, checkpointPresentationSha256: checkpointPresentationSha256(presentation) }
  if (context.sourcePlanSha256 !== intent.source_plan_sha256 || context.coverageManifest.content_hash !== intent.coverage_manifest_content_hash
    || context.checkpointPresentationSha256 !== intent.checkpoint_presentation_sha256
    || await checkpointGenerationFingerprint(path) !== intent.candidate_generation) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  await recoverCheckpointGeneration(runDir, { validationContext: context })
  const live = await checkpointGenerationFingerprint(join(runDir, 'test_progress'))
  if (live !== intent.candidate_generation) {
    await releaseOwnedWave(runDir, intent)
    fault(opts, 'released')
    await publishCheckpointGeneration(runDir, { stagedDirectory: path, expectedCurrentGeneration: intent.base_generation,
      validationContext: context, archiveDirectory: join(runDir, 'work/checkpoint-description-archives', `${intent.wave_id}-${randomUUID()}`) }, { faultPoint: opts.checkpointPublicationFaultPoint })
  }
  await appendEvent(runDir, { kind: 'checkpoint_description_published', stage: 'test_plan', id: intent.wave_id, attempt: 1, wave_id: intent.wave_id, candidate_generation: intent.candidate_generation })
  // Publication invalidates approval/review pointers; stale caller state must never be saved.
  return loadState(runDir)
}
