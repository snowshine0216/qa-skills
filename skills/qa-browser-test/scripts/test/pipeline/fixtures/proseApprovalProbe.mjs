import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture, approveProseFixture } from '../../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../../lib/progress-tracking/progressStore.mjs'
import { materializeProgressSnapshot } from '../../../lib/progress-tracking/progressRepository.mjs'
import { defaultTask, saveState } from '../../../lib/run-context/workflowState.mjs'
import { runProgressApprovalStage } from '../../../lib/pipeline/progressApprovalStage.mjs'
import { freezeCheckpointAttemptAuthority } from '../../../lib/unit-commit/checkpointAttemptAuthority.mjs'

const [mode = 'flag', defect = 'none'] = process.argv.slice(2)
const dir = await mkdtemp(join(tmpdir(), 't4-prose-approval-'))
async function seed() {
  const ctx = proseFixture()
  await mkdir(join(dir, 'context'))
  await writeFile(join(dir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
  await writeFile(join(dir, 'coverage_execution_manifest.json'), JSON.stringify(ctx.coverageManifest))
  await writeFile(join(dir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
  const progress = await initializeProgressStore(dir, ctx)
  const task = { ...defaultTask('synthetic-t4', '', null, { skip_confirm: mode === 'flag' }),
    stages: { test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'pending' } } }
  await approveProseFixture(dir, ctx, task, { stageOnly: true })
  await mkdir(join(dir, 'reviews'), { recursive: true })
  const { rename } = await import('node:fs/promises')
  await rename(join(dir, '.staging/reviews/test-plan'), join(dir, 'reviews/test-plan'))
  return { ctx, progress, task }
}
async function damage({ progress, task }) {
  if (defect === 'pending-review') task.stages.review.status = 'pending'
  if (defect === 'pending-plan') task.stages.test_plan.status = 'pending'
  if (['missing-review', 'stale-review', 'failed-review'].includes(defect)) {
    const path = join(dir, 'reviews/test-plan', `${progress.shards[0].id}.json`)
    if (defect === 'missing-review') { await rm(path); return }
    const review = JSON.parse(await readFile(path, 'utf8'))
    if (defect === 'stale-review') review.input_hashes.checkpoint_presentation_sha256 = '0'.repeat(64)
    else review.verdict = 'FAIL'
    await writeFile(path, JSON.stringify(review))
  }
  if (defect === 'malformed') {
    const path = join(dir, 'test_progress/shards', progress.shards[0].file)
    await writeFile(path, (await readFile(path, 'utf8')).replace('Sort panel appears.', 'Unknown row.'))
  }
  if (defect === 'header-block') {
    const snapshot = await materializeProgressSnapshot(dir)
    await writeFile(join(dir, 'user_feedback_header_source_block.json'), JSON.stringify({ snapshot_sha256: snapshot.sha256 }))
  }
}
try {
  const fixture = await seed()
  await damage(fixture)
  let state = { task: fixture.task, run: { run_id: fixture.task.run_id }, taskPath: join(dir, 'task.json'), runPath: join(dir, 'run.json') }
  await saveState(state)
  if (mode === 'normal') {
    try { await runProgressApprovalStage(state, { runDir: dir }) } catch (e) { if (e.type !== 'SpawnSignal') throw e }
    state = { ...state, task: JSON.parse(await readFile(state.taskPath, 'utf8')) }
    await writeFile(join(dir, 'user_approval_result.json'), JSON.stringify({ approved: true }))
  }
  let completed, error
  try { completed = await runProgressApprovalStage(state, { runDir: dir }); await saveState(completed) }
  catch (e) { error = e.code || e.message }
  let admission
  if (completed) {
    try {
      await freezeCheckpointAttemptAuthority({ runDir: dir, unitId: fixture.ctx.coverageManifest.execution_units[0].id, attempt: 1, generation: 1 })
      admission = 'accepted'
    } catch (e) { admission = e.code || e.message }
  }
  const snapshot = defect === 'malformed' ? null : await materializeProgressSnapshot(dir)
  console.log(JSON.stringify({ error, approval_status: completed?.task.stages.user_plan_approval.status,
    snapshot_bound: Boolean(snapshot && completed?.task.user_plan_approved_snapshot_sha256 === snapshot.sha256),
    presentation_bound: Boolean(snapshot && completed?.task.user_plan_approved_checkpoint_presentation_sha256 === snapshot.checkpoint_presentation.sha256),
    dispatch_admission: admission, approval_manifest_created: (await readdir(dir)).includes('spawn_manifest_user_approval.json') }))
} finally { await rm(dir, { recursive: true, force: true }) }
