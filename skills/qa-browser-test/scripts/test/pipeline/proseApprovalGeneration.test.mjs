import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture, approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration } from '../../lib/progress-tracking/presentationPublication.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { runProgressApprovalStage } from '../../lib/pipeline/progressApprovalStage.mjs'
import { freezeCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'

async function markReviewed(runDir, ctx) {
  await approveProseFixture(runDir, ctx, {}, { stageOnly: true })
  await cp(join(runDir, '.staging/reviews/test-plan'), join(runDir, 'reviews/test-plan'), { recursive: true })
}
async function seed(root, ctx) {
  const runDir = join(root, 'run')
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(ctx.coverageManifest))
  await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
  await initializeProgressStore(runDir, ctx)
  await markReviewed(runDir, ctx)
  const task = { ...defaultTask('synthetic-t4-generation', '', null, { skip_confirm: true }), stages: {
    test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'pending' },
  } }
  return { task, run: { run_id: task.run_id }, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') }
}
it('a new prose generation cannot reuse skip approval or semantic review from the previous generation', async () => {
  const root = await mkdtemp(join(tmpdir(), 't4-approval-generation-'))
  try {
    const A = proseFixture(), state = await seed(root, A), runDir = join(root, 'run')
    const approvedA = await runProgressApprovalStage(state, { runDir })
    await saveState(approvedA)
    const unitId = A.coverageManifest.execution_units[0].id
    await freezeCheckpointAttemptAuthority({ runDir, unitId, attempt: 1, generation: 1 })
    const B = { ...A, checkpointPresentation: { ...A.checkpointPresentation,
      entries: A.checkpointPresentation.entries.map(e => ({ ...e, text: `${e.text} Verify once.` })) } }
    const candidateDir = join(root, 'candidate')
    await initializeProgressStore(candidateDir, B)
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidateDir, 'test_progress'),
      expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')),
      validationContext: B, archiveDirectory: join(runDir, 'archive', 'B') })
    await expect(freezeCheckpointAttemptAuthority({ runDir, unitId, attempt: 2, generation: 2 })).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    const invalidated = JSON.parse(await readFile(state.taskPath, 'utf8'))
    expect(invalidated.user_plan_approved_checkpoint_presentation_sha256).not.toBe(checkpointPresentationSha256(B.checkpointPresentation))
    const replanned = { ...state, task: { ...invalidated, stages: { ...invalidated.stages,
      test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'pending' },
    } } }
    // Even plausible stage status cannot substitute for a PASS bound to B.
    await expect(runProgressApprovalStage(replanned, { runDir })).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await markReviewed(runDir, B)
    const approvedB = await runProgressApprovalStage(replanned, { runDir })
    await saveState(approvedB)
    expect(approvedB.task.user_plan_approved_checkpoint_presentation_sha256).toBe(checkpointPresentationSha256(B.checkpointPresentation))
    expect(approvedB.task.user_plan_approved_snapshot_sha256).not.toBe(approvedA.task.user_plan_approved_snapshot_sha256)
    await expect(freezeCheckpointAttemptAuthority({ runDir, unitId, attempt: 2, generation: 2 })).resolves.toMatchObject({
      checkpoint_presentation_sha256: checkpointPresentationSha256(B.checkpointPresentation),
    })
  } finally { await rm(root, { recursive: true, force: true }) }
})
