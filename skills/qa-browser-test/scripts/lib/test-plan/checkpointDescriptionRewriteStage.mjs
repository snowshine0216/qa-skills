// Description rewrite routing, distinct from the ordinary Setup-only shard path.
import { join } from 'node:path'
import { checkpointGenerationFingerprint } from '../progress-tracking/presentationPublication.mjs'
import { descriptionRewrites } from './checkpointDescriptionRewrite.mjs'
import { runCheckpointDescriptionStage, loadDescriptionContext } from './checkpointDescriptionStage.mjs'
import { pendingDescriptionSettlement, freezeDescriptionSettlement, publishDescriptionSettlement } from './checkpointDescriptionPublication.mjs'
import { resolveValidationContext } from '../progress-tracking/progressContext.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { checkpointPresentationSha256, checkpointError } from './checkpointPresentation.mjs'
export async function runDescriptionRewriteStage(state, opts, requests) {
  const { runDir } = opts
  const pending = await pendingDescriptionSettlement(runDir)
  if (pending) {
    const base = { ...await resolveValidationContextForRecovery(runDir), ...await loadDescriptionContext(runDir) }
    return publishDescriptionSettlement(runDir, pending, base, opts)
  }
  const baseGeneration = await checkpointGenerationFingerprint(join(runDir, 'test_progress'))
  const progress = await readProgress(runDir)
  if (await checkpointGenerationFingerprint(join(runDir, 'test_progress')) !== baseGeneration) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  const active = descriptionRewrites(requests, progress)
  if (!active.length) return state
  if (Object.entries(state.task.stages).some(([key, value]) => key !== 'test_plan' && value.status === 'in_progress')) throw checkpointError('CHECKPOINT_MIGRATION_BUSY')
  const ownedCheckIds = progress.checkpointPresentation.entries.filter((e) => active.some((r) => r.checkIds.includes(e.check_id))).map((e) => e.check_id)
  for (const request of active) {
    if (!request.checkIds?.length || request.checkIds.some((id) => !progress.checkpointPresentation.entries.some((e) => e.check_id === id && request.allowedUnitIds.includes(e.unit_id)))) throw checkpointError('CHECKPOINT_PRESENTATION_MEMBERSHIP')
  }
  const authored = await runCheckpointDescriptionStage(state, opts, { ownedCheckIds, rewriteRequests: active, baseEntries: progress.checkpointPresentation.entries,
    retainedEntries: progress.checkpointPresentation.entries.filter((e) => !ownedCheckIds.includes(e.check_id)) })
  if (checkpointPresentationSha256(authored.presentation) === progress.checkpointPresentationSha256) throw checkpointError('CHECKPOINT_DESCRIPTION_REWRITE_UNCHANGED')
  const context = { ...await resolveValidationContext(runDir), ...authored.context, checkpointPresentation: authored.presentation,
    checkpointPresentationSha256: checkpointPresentationSha256(authored.presentation) }
  const intent = await freezeDescriptionSettlement(runDir, authored, progress, context, active.map((r) => r.requestId), baseGeneration)
  return publishDescriptionSettlement(runDir, intent, context, opts)
}
async function resolveValidationContextForRecovery(runDir) {
  // Loading a live prose context during a post-swap recovery would read its recovery marker.
  // Explicit non-presentation inputs can be sourced from the existing loader without parsing progress.
  const { readJson } = await import('../../../../../lib/json-io.mjs')
  const { readObjectsManifest } = await import('../object-provisioning/objectsRepository.mjs')
  const envInfo = await readJson(join(runDir, 'context/environment.json'), {})
  const objectsAggregate = await readObjectsManifest(runDir).catch((e) => { if (e.code === 'OBJECTS_MISSING') return null; throw e })
  const { resolvePlanAccessContext } = await import('./planAccessRuntime.mjs')
  const planAccess = envInfo.library_execution_policy === 'required-five-ai-admin-v1' ? await resolvePlanAccessContext(envInfo) : null
  return { envInfo, objectsAggregate, planAccess }
}
