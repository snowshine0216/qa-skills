import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { createCheckpointPresentation } from '../../lib/test-plan/checkpointPresentation.mjs'
export function proseFixture() {
  const sourcePlanBytes = 'Safe synthetic plan\n- Formatting\n    - Sort panel\n        - Sort <P1>\n            - Open Sort\n                - Sort appears\n'
  const sourcePlanSha256 = sha256Bytes(sourcePlanBytes)
  const units = ['authoring', 'consumption'].map((mode) => ({ id: `scenario-01--Library-Report--${mode}`, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode, kind: 'browser', coverage_depth: 'master' }))
  const checks = units.map((u, i) => ({ check_id: String(i + 1).repeat(64), unit_id: u.id, source_scenario_id: 'scenario-01', check_kind: 'acceptance', action: 'Open Sort', expected: 'Sort appears', status_kind: 'required' }))
  const coverageManifest = freezeManifest({ coverage_contract_version: 2, content_hash: 'a'.repeat(64), source_scenarios: [{ id: 'scenario-01', title: 'Sort' }], execution_units: units, checks, dependencies: [], expected_counts: { browser_units: 2, checks: 2 } })
  const parsedPlan = { scenarios: [{ id: 'scenario-01', steps: [{ action: 'Open Sort', expected: 'Sort appears' }] }] }
  const entries = checks.map((c) => ({ unit_id: c.unit_id, check_id: c.check_id, text: 'Open Sort; the Sort panel appears.', source_refs: [{ scenario_id: 'scenario-01', step_index: 0 }] }))
  const checkpointPresentation = createCheckpointPresentation({ manifest: coverageManifest, parsedPlan, sourcePlanSha256, entries })
  return { coverageManifest, parsedPlan, sourcePlanBytes, sourcePlanSha256, checkpointPresentation, envInfo: {}, objectsAggregate: null, planAccess: null }
}

// Test-only preapproved semantic review artifacts at the repository/dispatch seam.
export async function approveProseFixture(runDir, context, task = {}, { stageOnly = false } = {}) {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { readProgress, materializeProgressSnapshot } = await import('../../lib/progress-tracking/progressRepository.mjs')
  const { checkpointPresentationSha256 } = await import('../../lib/test-plan/checkpointPresentation.mjs')
  const progress = await readProgress(runDir, context)
  const snapshot = await materializeProgressSnapshot(runDir, context)
  const reviewDirectory = stageOnly ? '.staging/reviews/test-plan' : 'reviews/test-plan'
  await mkdir(join(runDir, reviewDirectory), { recursive: true })
  const { buildLocalReviewRequest, buildHeaderReviewRequest } = await import('../../lib/review/reviewPromptBuilder.mjs')
  const { localApplicableRubrics, headerApplicableRubrics } = await import('../../lib/review/reviewRubrics.mjs')
  const common = { checkpointPresentation: context.checkpointPresentation, manifest: context.coverageManifest, objects: await (await import('../../lib/object-provisioning/objectsRepository.mjs')).readObjectsManifest(runDir).catch((error) => { if (error.code === 'OBJECTS_MISSING') return null; throw error }), strategyTestRunDir: join(runDir, 'strategy-test'), headerText: progress.headerText }
  for (const id of ['header', ...progress.shards.map((s) => s.id)]) {
    const rubrics = id === 'header' ? headerApplicableRubrics() : localApplicableRubrics()
    const shard = progress.shards.find((s) => s.id === id)
    const built = id === 'header' ? buildHeaderReviewRequest({ ...common, envInfo: context.envInfo, rubrics })
      : buildLocalReviewRequest({ ...common, shard: { id, unitIds: shard.unit_ids, text: shard.text }, parsedPlan: (await import('../../lib/test-plan/parseQaPlan.mjs')).parseQaPlan(context.sourcePlanBytes.toString('utf8')), rubrics })
    const target = id === 'header' ? { kind: 'header' } : { kind: 'shard', shard_id: id }
    await writeFile(join(runDir, reviewDirectory, `${id}.json`), JSON.stringify({ target, verdict: 'PASS', scores: Object.fromEntries(rubrics.map((r) => [r.id, 8])), findings: [], input_hashes: built.inputHashes }))
  }
  if (stageOnly) return
  await (await import('../../lib/progress-tracking/checkpointApproval.mjs')).captureCheckpointReviewBindings(runDir, progress, { ...context, objectsAggregate: common.objects })
  await writeFile(join(runDir, 'task.json'), JSON.stringify({ ...task, stages: { ...task.stages, review: { status: 'completed' } }, user_plan_approved_snapshot_sha256: snapshot.sha256, user_plan_approved_checkpoint_presentation_sha256: checkpointPresentationSha256(context.checkpointPresentation) }))
}

export async function seedCompletedProseFixture(runDir, finalReportStatus = 'completed') {
  const { mkdir, writeFile, appendFile, readFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { STAGE_ORDER } = await import('../../lib/run-context/workflowState.mjs')
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { freezeCheckpointAttemptAuthority } = await import('../../lib/unit-commit/checkpointAttemptAuthority.mjs')
  const { commitCheckLocked } = await import('../../lib/unit-commit/atomicCheckCommit.mjs')
  const A = proseFixture()
  const task = { run_id: 'synthetic-completed-A', scenarios: A.coverageManifest.execution_units.map((u) => ({ id: u.id, status: 'pass' })), stages: Object.fromEntries(STAGE_ORDER.map((key) => [key, { status: key === 'final_report' ? finalReportStatus : 'completed' }])) }
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'context/qa_plan_input.md'), A.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(A.coverageManifest))
  await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: task.run_id, strategy_test_run_dir: join(runDir, 'synthetic-strategy-test'), capture: { c3Enabled: false }, probes: { c2Enabled: false } }))
  await writeFile(join(runDir, 'events.jsonl'), '')
  await initializeProgressStore(runDir, A)
  await approveProseFixture(runDir, A, task)
  for (const check of A.coverageManifest.checks) {
    await freezeCheckpointAttemptAuthority({ runDir, unitId: check.unit_id, attempt: 1, generation: 1 })
    await appendFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start', stage: 'execution', id: check.unit_id, scenario_id: check.unit_id, attempt: 1 }) + '\n')
    await commitCheckLocked({ runDir, kind: 'scenario', unitId: check.unit_id, checkId: check.check_id, status: 'pass', attempt: 1, generation: 1, evidence: 'Safe synthetic A observation' })
    await writeFile(join(runDir, 'scenarios', check.unit_id, 'result.json'), JSON.stringify({ scenario_id: check.unit_id, status: 'pass', steps_total: 1, steps_pass: 1, check_results: [{ check_id: check.check_id, status: 'pass' }] }))
    await appendFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_end', stage: 'execution', id: check.unit_id, scenario_id: check.unit_id, attempt: 1 }) + '\n')
  }
  await approveProseFixture(runDir, A, task)
  await writeFile(join(runDir, 'final_report.md'), 'Immutable historical A report\n')
  const paths = A.coverageManifest.checks.flatMap((check) => ['check_journal.json', 'result.json'].map((file) => join(runDir, 'scenarios', check.unit_id, file)))
  const history = Object.fromEntries(await Promise.all(paths.map(async (path) => [path, sha256Bytes(await readFile(path))])))
  return { A, task, history }
}
