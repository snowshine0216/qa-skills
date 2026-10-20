import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture, approveProseFixture } from './proseLifecycle.fixtures.mjs'
import { initializeProgressStore, checkoutProgressShard, promoteProgressShard, mutateProgressUnit } from '../../lib/progress-tracking/progressStore.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { runProgressApprovalStage } from '../../lib/pipeline/progressApprovalStage.mjs'
import { freezeCheckpointAttemptAuthority, readCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { commitCheckLocked } from '../../lib/unit-commit/atomicCheckCommit.mjs'

const directories = []
afterEach(async () => { await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function fixture(mode = 'flag') {
  const runDir = await mkdtemp(join(tmpdir(), 'bound-review-'))
  directories.push(runDir)
  const context = proseFixture()
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
  const progress = await initializeProgressStore(runDir, context)
  const task = { ...defaultTask('bound-review', '', null, { skip_confirm: mode === 'flag' }), stages: { test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'pending' } } }
  await approveProseFixture(runDir, context, task, { stageOnly: true })
  await mkdir(join(runDir, 'reviews'))
  await rename(join(runDir, '.staging/reviews/test-plan'), join(runDir, 'reviews/test-plan'))
  const state = { task, run: { run_id: task.run_id }, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') }
  await saveState(state)
  return { runDir, context, progress, state, args: { runDir, unitId: context.coverageManifest.execution_units[0].id, attempt: 1, generation: 1 } }
}
async function editSetup(f) {
  const checkout = await checkoutProgressShard(f.runDir, f.progress.shards[0].id, { actor: 'planner' })
  const before = await readFile(checkout.stagingPath, 'utf8')
  const after = before.replace(/1\. \[ \] [^\n]+/, '1. [ ] Open Format and leave Sort closed.')
  expect(after).not.toBe(before)
  await writeFile(checkout.stagingPath, after)
  expect((await promoteProgressShard(f.runDir, checkout)).changed).toBe(true)
}
async function approve(f, mode = 'flag') {
  const previous = process.env.QA_BROWSER_SKIP_CONFIRM
  if (mode === 'env') process.env.QA_BROWSER_SKIP_CONFIRM = 'true'
  try {
    let state = f.state
    if (mode === 'normal') {
      await expect(runProgressApprovalStage(f.state, { runDir: f.runDir })).rejects.toMatchObject({ type: 'SpawnSignal' })
      state = { ...state, task: JSON.parse(await readFile(state.taskPath)) }
      const manifest = JSON.parse(await readFile(join(f.runDir, 'spawn_manifest_user_approval.json')))
      await writeFile(join(f.runDir, 'user_approval_result.json'), JSON.stringify({ approved: true, snapshot_sha256: manifest.snapshot_sha256 }))
    }
    const done = await runProgressApprovalStage(state, { runDir: f.runDir })
    await saveState(done)
    return done
  } finally {
    if (previous === undefined) delete process.env.QA_BROWSER_SKIP_CONFIRM
    else process.env.QA_BROWSER_SKIP_CONFIRM = previous
  }
}
it.each(['flag', 'env', 'normal'])('rejects stale reviewed Setup at %s approval, then accepts actual fresh review', async (mode) => {
  const f = await fixture(mode)
  await editSetup(f)
  await expect(approve(f, mode)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  await approveProseFixture(f.runDir, f.context, f.state.task)
  expect((await approve(f, mode)).task.stages.user_plan_approval.status).toBe('completed')
  await expect(freezeCheckpointAttemptAuthority(f.args)).resolves.toMatchObject({ unit_id: f.args.unitId })
})
it.each(['flag', 'env', 'normal'])('allows unchanged actual review through %s approval and real admission', async (mode) => {
  const f = await fixture(mode)
  await approve(f, mode)
  await expect(freezeCheckpointAttemptAuthority(f.args)).resolves.toMatchObject({ unit_id: f.args.unitId })
})
it('rejects Setup drift after admission at both subsequent admission and terminal authority', async () => {
  const f = await fixture()
  await approve(f)
  await freezeCheckpointAttemptAuthority(f.args)
  await editSetup(f)
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  await expect(readCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it('keeps reviewed authority across a real first mark-check and runtime Setup/status projections', async () => {
  const f = await fixture()
  await approve(f)
  await freezeCheckpointAttemptAuthority(f.args)
  const check = f.context.coverageManifest.checks[0]
  await commitCheckLocked({ ...f.args, kind: 'scenario', checkId: check.check_id, status: 'pass', evidence: 'Sort panel observed' })
  await mutateProgressUnit(f.runDir, f.args.unitId, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass', { ...f.context, unitId: f.args.unitId }).replace(/1\. \[ \]/, '1. [x]').replace('**Status:** ⏳ Pending', '**Status:** 🔄 In Progress'))
  expect((await readProgress(f.runDir)).assembledText).toContain('- [x] Open Sort')
  await expect(freezeCheckpointAttemptAuthority(f.args)).resolves.toMatchObject({ unit_id: f.args.unitId })
  await expect(freezeCheckpointAttemptAuthority({ ...f.args, unitId: f.context.coverageManifest.execution_units[1].id })).resolves.toMatchObject({ attempt: 1 })
})
it('rechecks review on normal approval consumption and preserves an unconsumed response', async () => {
  const f = await fixture('normal')
  await expect(runProgressApprovalStage(f.state, { runDir: f.runDir })).rejects.toMatchObject({ type: 'SpawnSignal' })
  const task = JSON.parse(await readFile(f.state.taskPath))
  const manifest = JSON.parse(await readFile(join(f.runDir, 'spawn_manifest_user_approval.json')))
  const responsePath = join(f.runDir, 'user_approval_result.json')
  await writeFile(responsePath, JSON.stringify({ approved: true, snapshot_sha256: manifest.snapshot_sha256 }))
  await editSetup(f)
  await expect(runProgressApprovalStage({ ...f.state, task }, { runDir: f.runDir })).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  expect(JSON.parse(await readFile(responsePath)).approved).toBe(true)
})
it.each(['target', 'header', 'manifest', 'source', 'objects', 'rubric'])('rejects a real review built for another %s input', async (changed) => {
  const f = await fixture()
  const { buildLocalReviewRequest } = await import('../../lib/review/reviewPromptBuilder.mjs')
  const { localApplicableRubrics } = await import('../../lib/review/reviewRubrics.mjs')
  const { parseQaPlan } = await import('../../lib/test-plan/parseQaPlan.mjs')
  const shard = f.progress.shards[0]
  const original = JSON.parse(await readFile(join(f.runDir, 'reviews/test-plan', `${shard.id}.json`)))
  const input = { shard: { id: shard.id, unitIds: shard.unit_ids, text: shard.text }, headerText: f.progress.headerText,
    manifest: f.context.coverageManifest, parsedPlan: parseQaPlan(f.context.sourcePlanBytes),
    objects: { strategy_objects: [], standalone_files: [] }, rubrics: localApplicableRubrics(),
    strategyTestRunDir: join(f.runDir, 'strategy-test'), checkpointPresentation: f.context.checkpointPresentation }
  const changes = {
    target: { shard: { ...input.shard, text: shard.text.replace('natural language instruction', 'Earlier preparation') } },
    header: { headerText: `${input.headerText}\nEarlier header\n` },
    manifest: { manifest: { ...input.manifest, execution_units: input.manifest.execution_units.map((u) => ({ ...u, coverage_depth: 'secondary' })) } },
    source: { parsedPlan: { ...input.parsedPlan, scenarios: input.parsedPlan.scenarios.map((s) => ({ ...s, title: 'Earlier scenario' })) } },
    objects: { objects: { ...input.objects, iteration_fixture_bindings: [{ source_scenario_id: 'scenario-01', fixture_name: 'Earlier fixture' }] } },
    rubric: { rubrics: input.rubrics.map((r) => ({ ...r, description: `${r.description} Earlier contract.` })) },
  }
  const prior = buildLocalReviewRequest({ ...input, ...changes[changed] })
  expect(prior.inputHashes).not.toEqual(original.input_hashes)
  await writeFile(join(f.runDir, 'reviews/test-plan', `${shard.id}.json`), JSON.stringify({ ...original, input_hashes: prior.inputHashes }))
  await expect(approve(f)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it('rejects a stale header review environment slice even when header Markdown is unchanged', async () => {
  const f = await fixture()
  await writeFile(join(f.runDir, 'context/environment.json'), JSON.stringify({ previous_unused_environment_field: 'changed' }))
  await expect(approve(f)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it('does not trust edited or missing immutable reviewed target bytes after approval', async () => {
  const f = await fixture()
  await approve(f)
  const review = JSON.parse(await readFile(join(f.runDir, 'reviews/test-plan', `${f.progress.shards[0].id}.json`)))
  const targetPath = join(f.runDir, 'derived', `reviewed_progress_shard.${review.input_hashes.target_sha256}.md`)
  await writeFile(targetPath, 'Invalid reviewed content\n')
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  await rm(targetPath)
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it.each(['flag', 'normal'].flatMap((mode) => ['Status', 'Setup', 'Checks'].map((literal) => ({ mode, literal }))))('binds fenced $literal in supported Setup after $mode approval', async ({ mode, literal }) => {
  const f = await fixture(mode)
  const checkout = await checkoutProgressShard(f.runDir, f.progress.shards[0].id, { actor: 'planner' })
  const before = await readFile(checkout.stagingPath, 'utf8')
  const setup = before.match(/\*\*Setup:\*\*\n[^]*?(?=\n\*\*Checks:\*\*)/)[0]
  const literals = { Status: ['**Status:** Alpha', '**Status:** Beta'], Setup: ['**Setup:**\n1. [ ] Literal example', '**Setup:**\n1. [x] Literal example'], Checks: ['**Checks:**\n- [ ] Literal example', '**Checks:**\n- [x] Literal example'] }
  const [oldLiteral, newLiteral] = literals[literal]
  const example = `${setup}\n\`\`\`text\n${oldLiteral}\n\`\`\`\n\n`
  const candidate = before.replace(`${setup}\n`, '').replace('**Status:**', `${example}**Status:**`)
  await writeFile(checkout.stagingPath, candidate)
  expect((await promoteProgressShard(f.runDir, checkout)).changed).toBe(true)
  expect((await readProgress(f.runDir)).assembledText).toContain(oldLiteral)
  await approveProseFixture(f.runDir, f.context, f.state.task)
  await approve(f, mode)
  await mutateProgressUnit(f.runDir, f.args.unitId, 'runtime', (text) => updateCheckBoxById(text, f.context.coverageManifest.checks[0].check_id, 'pass', { ...f.context, unitId: f.args.unitId }).replace('1. [ ] <natural', '1. [x] <natural').replace('**Status:** ⏳ Pending', '**Status:** 🔄 In Progress'))
  await expect(freezeCheckpointAttemptAuthority(f.args)).resolves.toMatchObject({ attempt: 1 })
  const edit = await checkoutProgressShard(f.runDir, f.progress.shards[0].id, { actor: literal === 'Setup' ? 'runtime' : 'planner' })
  await writeFile(edit.stagingPath, (await readFile(edit.stagingPath, 'utf8')).replace(oldLiteral, newLiteral))
  expect((await promoteProgressShard(f.runDir, edit)).changed).toBe(true)
  expect((await readProgress(f.runDir)).assembledText).toContain(newLiteral)
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
it('keeps section-looking literals and checkbox examples in fenced Notes static', async () => {
  const f = await fixture()
  const checkout = await checkoutProgressShard(f.runDir, f.progress.shards[0].id, { actor: 'planner' })
  const example = '**Notes:**\n~~~text\n**Setup:**\n1. [ ] Static example\n~~~\n\n'
  await writeFile(checkout.stagingPath, (await readFile(checkout.stagingPath, 'utf8')).replace('**Status:**', `${example}**Status:**`))
  expect((await promoteProgressShard(f.runDir, checkout)).changed).toBe(true)
  await approveProseFixture(f.runDir, f.context, f.state.task)
  await approve(f)
  await freezeCheckpointAttemptAuthority(f.args)
  const edit = await checkoutProgressShard(f.runDir, f.progress.shards[0].id, { actor: 'planner' })
  await writeFile(edit.stagingPath, (await readFile(edit.stagingPath, 'utf8')).replace('1. [ ] Static example', '1. [x] Static example'))
  expect((await promoteProgressShard(f.runDir, edit)).changed).toBe(true)
  await expect(freezeCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
