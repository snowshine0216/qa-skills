import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, writeFile, rename, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { sha256Bytes, canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { proseFixture, approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { runProgressApprovalStage } from '../../lib/pipeline/progressApprovalStage.mjs'
import { freezeCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { buildHeaderReviewObjectsBytes } from '../../lib/review/fixtureReviewProjection.mjs'
import { loadReviewedFixtureInputs } from '../../lib/review/reviewedFixtureInputs.mjs'

const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function fixture(objects = null) {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-fixtures-')); dirs.push(runDir)
  const context = { ...proseFixture(), objectsAggregate: objects }
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  if (objects) await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify(objects))
  const progress = await initializeProgressStore(runDir, context)
  const task = { ...defaultTask('fixture-review', '', null, { skip_confirm: true }), stages: { test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'pending' } } }
  await approveProseFixture(runDir, context, task, { stageOnly: true })
  await mkdir(join(runDir, 'reviews'))
  await rename(join(runDir, '.staging/reviews/test-plan'), join(runDir, 'reviews/test-plan'))
  const state = { task, run: { run_id: task.run_id }, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') }
  await saveState(state)
  await saveState(await runProgressApprovalStage(state, { runDir }))
  const args = { runDir, unitId: context.coverageManifest.execution_units[0].id, attempt: 1, generation: 1 }
  await expect(freezeCheckpointAttemptAuthority(args)).resolves.toMatchObject({ unit_id: args.unitId })
  const reviewPath = join(runDir, 'reviews/test-plan/header.json')
  const review = JSON.parse(await readFile(reviewPath))
  const summary = join(runDir, 'derived', `reviewed_progress_objects.${review.input_hashes.objects_slice_sha256}.json`)
  const baselineHash = JSON.parse(await readFile(summary)).reviewed_fixture_inputs_sha256
  const baseline = join(runDir, 'derived', `reviewed_fixture_inputs.${baselineHash}.json`)
  const paths = [state.taskPath, reviewPath, ...progress.shards.map((s) => join(runDir, 'reviews/test-plan', `${s.id}.json`)),
    join(runDir, 'derived', `test_progress.${(JSON.parse(await readFile(state.taskPath))).user_plan_approved_snapshot_sha256}.md`)]
  const history = Object.fromEntries(await Promise.all(paths.map(async (path) => [path, sha256Bytes(await readFile(path))])))
  return { runDir, args, summary, baseline, history }
}

it.each(['baseline', 'summary'].flatMap((kind) => ['missing', 'corrupt', 'symlink', 'substituted'].map((fault) => ({ kind, fault }))))('rejects $fault $kind snapshot without changing review/approval/history', async ({ kind, fault }) => {
  const f = await fixture()
  const path = f[kind]
  if (fault === 'missing') await rm(path)
  if (fault === 'corrupt') await writeFile(path, '{broken')
  if (fault === 'substituted') await writeFile(path, canonicalLeanJson({ unrelated_generation: true }))
  if (fault === 'symlink') {
    const copy = `${path}.copy`; await rename(path, copy); await symlink(copy, path)
  }
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  for (const [file, hash] of Object.entries(f.history)) expect(sha256Bytes(await readFile(file))).toBe(hash)
})
it('keeps pre-baseline prose exact-current-only and never captures a historical baseline after drift', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'old-fixture-review-')); dirs.push(runDir)
  await mkdir(join(runDir, 'reviews/test-plan'), { recursive: true })
  const objects = { strategy_objects: [{ name: 'Reviewed', object_type: 'report', created: false }] }
  const presentation = proseFixture().checkpointPresentation
  const hash = sha256Bytes(buildHeaderReviewObjectsBytes(objects, presentation, false))
  await writeFile(join(runDir, 'reviews/test-plan/header.json'), JSON.stringify({ input_hashes: { objects_slice_sha256: hash } }))
  await expect(loadReviewedFixtureInputs(runDir, objects, presentation, {}, { admitted: true })).resolves.toMatchObject({ bindReviewedFixtures: false })
  await expect(loadReviewedFixtureInputs(runDir, { strategy_objects: [{ ...objects.strategy_objects[0], created: true }] }, presentation, {}, { admitted: true })).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  await expect(readFile(join(runDir, 'derived'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('rejects snapshots substituted from another actually approved fixture generation', async () => {
  const f = await fixture()
  const other = await fixture({ strategy_objects: [], standalone_files: [], creation_invariants: ['Another reviewed generation'] })
  expect(await readFile(f.summary, 'utf8')).not.toBe(await readFile(other.summary, 'utf8'))
  await writeFile(f.summary, await readFile(other.summary))
  await writeFile(f.baseline, await readFile(other.baseline))
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  for (const [file, hash] of Object.entries(f.history)) expect(sha256Bytes(await readFile(file))).toBe(hash)
})
