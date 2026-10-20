import { it, expect, afterEach } from 'vitest'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { authoringFixture, captureWave, draftFor } from './checkpointAuthoring.fixtures.mjs'
import { buildDescriptionPackets } from '../../lib/test-plan/checkpointDescriptionContext.mjs'
import { dispatchV2PlannerWave } from '../../lib/test-plan/testPlanV2Dispatch.mjs'
import { loadState, saveState } from '../../lib/run-context/workflowState.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
import { appendReviewRewriteRequestedEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { loadPendingRewriteRequests } from '../../lib/test-plan/testPlanRewriteRequests.mjs'
import { computeDescriptionRewriteId } from '../../lib/test-plan/checkpointDescriptionRewrite.mjs'
import { dispatchShardedReview } from '../../lib/review/reviewDispatch.mjs'
import { approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true }))) })
async function seedPlan() {
  const f = await authoringFixture(); dirs.push(f.runDir)
  const wave = await captureWave(dispatchV2PlannerWave(f.state, { runDir: f.runDir }))
  const packets = buildDescriptionPackets(f)
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify(draftFor(f, packets.find((p) => p.id === r.packet_id))))
  const setup = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of setup.requests) {
    const text = await readFile(r.dispatch.args.output_file, 'utf8')
    await writeFile(r.dispatch.args.output_file, text.replaceAll('<natural language instruction — navigate to the fixture and prepare for checks>', 'Open Sort fixture, preserving its saved state.'))
  }
  await saveState(await dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  return f
}
async function requestRewrite(f) {
  const progress = await readProgress(f.runDir)
  const shard = progress.shards[0]
  const request = { rewriteTarget: 'description', shardId: shard.id, allowedUnitIds: shard.unit_ids,
    checkIds: progress.checkpointPresentation.entries.map((e) => e.check_id), feedback: 'Preserve the exact observable Sort panel state.',
    reviewRound: 1, requestedBy: 'review', baseShardSha256: (await import('../../../../../lib/canonical-json.mjs')).sha256Bytes(shard.text),
    basePresentationSha256: progress.checkpointPresentationSha256 }
  request.requestId = computeDescriptionRewriteId(request)
  await appendReviewRewriteRequestedEvent(f.runDir, request)
  const state = await loadState(f.runDir)
  await saveState({ ...state, task: { ...state.task, stages: { ...state.task.stages, test_plan: { status: 'pending' }, review: { status: 'pending' } },
    user_plan_approved_snapshot_sha256: 'a'.repeat(64), user_plan_approved_checkpoint_presentation_sha256: progress.checkpointPresentationSha256 } })
  return request
}
it('durably reconstructs typed requests and preserves legacy origin/default compatibility', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  expect((await loadPendingRewriteRequests(f.runDir))[0]).toEqual(request)
  const changed = { ...request, basePresentationSha256: 'f'.repeat(64) }
  expect(computeDescriptionRewriteId(changed)).not.toBe(request.requestId)
})
it('semantic reviewer FAIL routes descriptions to the prepass instead of accepting Setup-only repair', async () => {
  const f = await seedPlan()
  const state = await loadState(f.runDir)
  await approveProseFixture(f.runDir, f, state.task, { stageOnly: true })
  const progress = await readProgress(f.runDir), id = progress.shards[0].id
  const path = join(f.runDir, '.staging/reviews/test-plan', `${id}.json`)
  const result = JSON.parse(await readFile(path, 'utf8'))
  result.verdict = 'FAIL'; result.scores.step_specificity = 0
  result.findings = [{ rubric_id: 'step_specificity', message: 'Description omits the observable panel.', shard_id: id,
    unit_ids: progress.shards[0].unit_ids, rewrite_target: 'description', check_ids: [f.coverageManifest.checks[0].check_id] }]
  await writeFile(path, JSON.stringify(result))
  const reviewed = await dispatchShardedReview(state, { runDir: f.runDir })
  expect(reviewed.task.stages.test_plan.status).toBe('pending')
  expect((await loadPendingRewriteRequests(f.runDir))[0].rewriteTarget).toBe('description')
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  expect(wave.requests[0].dispatch.args.output_format).toBe('json')
})
it('settles/releases owned wave and resumes exact candidate after release crash; invalidations survive repeated restart', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of wave.requests) {
    const entries = f.checkpointPresentation.entries.filter((e) => request.checkIds.includes(e.check_id)).map((e) => ({ ...e, text: 'Open Sort; observe the complete Sort panel.' }))
    await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }), entries }))
  }
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir, checkpointAuthoringFaultPoint: 'released' })).rejects.toThrow(/CHECKPOINT_AUTHORING_FAULT/)
  const released = await loadState(f.runDir)
  expect(released.task.stages.test_plan.status).toBe('pending')
  expect((await readProgress(f.runDir)).checkpointPresentationSha256).toBe(request.basePresentationSha256)
  // A late obsolete writer must not replace the frozen candidate on restart.
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, '{}')
  const completed = await dispatchV2PlannerWave(released, { runDir: f.runDir })
  expect(completed.task.stages.test_plan.status).toBe('completed')
  expect(completed.task.user_plan_approved_snapshot_sha256).toBeUndefined()
  const next = await readProgress(f.runDir)
  expect(next.assembledText).toContain('Open Sort fixture, preserving its saved state.')
  expect(next.assembledText).toContain('observe the complete Sort panel')
  expect(next.checkpointPresentationSha256).not.toBe(request.basePresentationSha256)
  // Even a caller retaining its pre-publication task cannot restore obsolete approval pointers.
  await saveState(await dispatchV2PlannerWave(released, { runDir: f.runDir }))
  expect((await loadState(f.runDir)).task.user_plan_approved_snapshot_sha256).toBeUndefined()
  expect((await readEvents(f.runDir)).filter((e) => e.kind === 'checkpoint_description_settled')).toHaveLength(1)
})
it('keeps foreign active owners blocked and rejects arbitrary authoring-stage reset', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }),
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, text: 'Open Sort; observe the complete Sort panel.' })) }))
  const state = await loadState(f.runDir)
  await saveState({ ...state, task: { ...state.task, stages: { ...state.task.stages, execution: { status: 'in_progress' } } } })
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toThrow(/CHECKPOINT_MIGRATION_BUSY/)
  expect((await readProgress(f.runDir)).checkpointPresentationSha256).toBe(request.basePresentationSha256)
  await saveState({ ...state, task: { ...state.task, stages: { ...state.task.stages, test_plan: { status: 'pending' } } } })
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toThrow(/CHECKPOINT_MIGRATION_BUSY/)
})
for (const point of ['archived', 'swapped', 'pointers']) it(`recovers publication crash at ${point} without restoring approval`, async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }),
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, text: 'Open Sort; observe the complete Sort panel.' })) }))
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir, checkpointPublicationFaultPoint: point })).rejects.toThrow(/CHECKPOINT_FAULT/)
  // T1 recovery remains a required explicit boundary before loadState/ordinary reads.
  const { recoverCheckpointGeneration } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  await recoverCheckpointGeneration(f.runDir, { validationContext: { ...f, checkpointPresentation: { ...f.checkpointPresentation,
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, text: 'Open Sort; observe the complete Sort panel.' })) } } })
  await saveState(await dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  await saveState(await dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  expect((await loadState(f.runDir)).task.user_plan_approved_snapshot_sha256).toBeUndefined()
  expect((await readProgress(f.runDir)).assembledText).toContain('observe the complete Sort panel')
})
it('source-ref-only digest changes require fresh review even when Markdown target bytes stay identical', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  const before = await readProgress(f.runDir)
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  // A repeated exact source occurrence is represented here by an additional valid reference.
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }),
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, source_refs: [...e.source_refs, ...e.source_refs] })) }))
  await saveState(await dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  const after = await readProgress(f.runDir)
  expect(after.shards.map((s) => s.text)).toEqual(before.shards.map((s) => s.text))
  expect(after.checkpointPresentationSha256).not.toBe(before.checkpointPresentationSha256)
  expect((await loadState(f.runDir)).task.stages.review.status).toBe('pending')
  const reviewWave = await captureWave(runShardedReviewStageForTest(f.runDir))
  expect(reviewWave.requests.some((r) => r.target_id === after.shards[0].id)).toBe(true)
})
async function runShardedReviewStageForTest(runDir) {
  const { runShardedReviewStage } = await import('../../lib/review/shardedReviewStage.mjs')
  return runShardedReviewStage(await loadState(runDir), { runDir })
}
it('full prose repartitions while preserving Setup, Notes and observed glyphs by unit identity', async () => {
  const f = await seedPlan()
  const { mutateProgressUnit } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { updateCheckBoxById } = await import('../../lib/progress-tracking/progressMdWriter.mjs')
  const unit = f.coverageManifest.execution_units[0], check = f.coverageManifest.checks[0]
  await mutateProgressUnit(f.runDir, unit.id, 'planner', (text) => text + '\n**Notes:** retain this unit note\n')
  await mutateProgressUnit(f.runDir, unit.id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass', { ...f, unitId: unit.id }))
  const request = await requestRewrite(f)
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }),
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, text: `Open Sort; Sort appears. ${'Visible detail; '.repeat(1000)}`.trim() })) }))
  await saveState(await dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  const progress = await readProgress(f.runDir)
  expect(progress.shards.length).toBe(2)
  expect(progress.assembledText).toContain('**Notes:** retain this unit note')
  expect(progress.assembledText).toContain('- [x] Open Sort; Sort appears.')
  expect(progress.parsed.scenarios.map((s) => s.id)).toEqual(f.coverageManifest.execution_units.map((u) => u.id))
})
it('unchanged description drafts consume the bounded packet retry budget', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  let wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (let i = 0; i < 2; i++) {
    for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify(draftFor(f, { checkIds: request.checkIds })))
    wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
    expect(wave.requests[0].attempt).toBe(i + 2)
  }
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toThrow(/3.*attempt/)
})
it('a canonical status change after candidate read cannot be overwritten by a later settlement', async () => {
  const f = await seedPlan(), request = await requestRewrite(f)
  const { checkpointGenerationFingerprint } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  const { runCheckpointDescriptionStage } = await import('../../lib/test-plan/checkpointDescriptionStage.mjs')
  const { freezeDescriptionSettlement } = await import('../../lib/test-plan/checkpointDescriptionPublication.mjs')
  const { resolveValidationContext } = await import('../../lib/progress-tracking/progressContext.mjs')
  const { mutateProgressUnit } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { updateCheckBoxById } = await import('../../lib/progress-tracking/progressMdWriter.mjs')
  const wave = await captureWave(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir }))
  for (const r of wave.requests) await writeFile(r.dispatch.args.output_file, JSON.stringify({ ...draftFor(f, { checkIds: request.checkIds }),
    entries: f.checkpointPresentation.entries.map((e) => ({ ...e, text: 'Open Sort; observe the complete Sort panel.' })) }))
  const base = await checkpointGenerationFingerprint(join(f.runDir, 'test_progress'))
  const progress = await readProgress(f.runDir)
  const authored = await runCheckpointDescriptionStage(await loadState(f.runDir), { runDir: f.runDir }, { ownedCheckIds: request.checkIds, rewriteRequests: [request] })
  const context = { ...await resolveValidationContext(f.runDir), ...authored.context, checkpointPresentation: authored.presentation }
  const check = f.coverageManifest.checks[0]
  await mutateProgressUnit(f.runDir, check.unit_id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass', { ...f, unitId: check.unit_id }))
  await expect(freezeDescriptionSettlement(f.runDir, authored, progress, context, [request.requestId], base)).rejects.toThrow(/CHECKPOINT_GENERATION_STALE/)
  expect((await readProgress(f.runDir)).assembledText).toContain('- [x] Open Sort; the Sort panel appears.')
})
it('active execution rejects description authoring before dispatch or manifest overwrite', async () => {
  const f = await seedPlan(); await requestRewrite(f)
  const state = await loadState(f.runDir)
  await saveState({ ...state, task: { ...state.task, stages: { ...state.task.stages, execution: { status: 'in_progress' } } } })
  const before = await readFile(join(f.runDir, 'spawn_manifest_test_plan.json'), 'utf8')
  await expect(dispatchV2PlannerWave(await loadState(f.runDir), { runDir: f.runDir })).rejects.toThrow(/CHECKPOINT_MIGRATION_BUSY/)
  expect(await readFile(join(f.runDir, 'spawn_manifest_test_plan.json'), 'utf8')).toBe(before)
  expect((await readEvents(f.runDir)).filter((e) => e.kind === 'checkpoint_description_dispatched')).toHaveLength(1)
})
