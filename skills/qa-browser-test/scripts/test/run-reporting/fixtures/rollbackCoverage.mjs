import { mkdir, writeFile, readFile, appendFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { proseFixture, approveProseFixture } from '../../progress-tracking/proseLifecycle.fixtures.mjs'
import { freezeManifest } from '../../../lib/coverage-contract/manifestFreeze.mjs'
import { appendCheckEvent } from '../../../lib/coverage-contract/checkJournal.mjs'
import { createCheckpointPresentation } from '../../../lib/test-plan/checkpointPresentation.mjs'
import { initializeProgressStore } from '../../../lib/progress-tracking/progressStore.mjs'
import { publishCheckpointGeneration, checkpointGenerationFingerprint } from '../../../lib/progress-tracking/presentationPublication.mjs'
import { freezeCheckpointAttemptAuthority } from '../../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { commitCheckLocked } from '../../../lib/unit-commit/atomicCheckCommit.mjs'
import { STAGE_ORDER } from '../../../lib/run-context/workflowState.mjs'

async function seedHistory(runDir, context, kinds) {
  for (const [i, check] of context.coverageManifest.checks.entries()) {
    const directory = join(runDir, 'scenarios', check.unit_id)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'result.json'), JSON.stringify({ scenario_id: check.unit_id, status: 'pass', check_results: [{ ...check, status: 'pass' }] }))
    if (kinds[i] === 'prose') {
      await freezeCheckpointAttemptAuthority({ runDir, unitId: check.unit_id, attempt: 1, generation: 1 })
      await appendFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start', stage: 'execution', id: check.unit_id, scenario_id: check.unit_id, attempt: 1 }) + '\n')
      await commitCheckLocked({ runDir, kind: 'scenario', unitId: check.unit_id, checkId: check.check_id, status: 'pass', evidence: 'Observed synthetic prose result', attempt: 1, generation: 1 })
      await appendFile(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_end', stage: 'execution', id: check.unit_id, scenario_id: check.unit_id, attempt: 1 }) + '\n')
    } else if (kinds[i] === 'legacy') {
      await writeFile(join(directory, 'check_journal.json'), JSON.stringify(appendCheckEvent([], { check_id: check.check_id, status: 'pass', evidence: 'Observed legacy result' })))
    }
  }
}

async function historyFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => { if (error.code === 'ENOENT') return []; throw error })
  const groups = await Promise.all(entries.map(entry => entry.isDirectory() ? historyFiles(join(directory, entry.name)) : [join(directory, entry.name)]))
  return groups.flat()
}

export async function seedRollbackCoverage(root, kinds = ['prose', 'prose'], { rollback = true } = {}) {
  const runDir = join(root, 'run'), legacyDir = join(root, 'legacy'), base = proseFixture()
  const coverageManifest = freezeManifest({ ...base.coverageManifest, checks: base.coverageManifest.checks.map(c => ({ ...c, coverage_depth: 'master' })) })
  const context = { ...base, coverageManifest, checkpointPresentation: createCheckpointPresentation({ manifest: coverageManifest, parsedPlan: base.parsedPlan, sourcePlanSha256: base.sourcePlanSha256, entries: base.checkpointPresentation.entries }) }
  const task = { run_id: 'synthetic-rollback', scenarios: coverageManifest.execution_units.map(u => ({ id: u.id, status: 'pass' })), stages: Object.fromEntries(STAGE_ORDER.map(s => [s, { status: 'completed' }])) }
  await mkdir(join(runDir, 'context'), { recursive: true })
  for (const [name, text] of [['context/qa_plan_input.md', context.sourcePlanBytes], ['coverage_execution_manifest.json', JSON.stringify(coverageManifest)], ['objects_to_create.json', JSON.stringify({ strategy_objects: [], standalone_files: [] })], ['events.jsonl', '']]) await writeFile(join(runDir, name), text)
  await initializeProgressStore(runDir, context)
  await approveProseFixture(runDir, context, task)
  await seedHistory(runDir, context, kinds)
  if (rollback) {
    await initializeProgressStore(legacyDir, { ...context, checkpointPresentation: null })
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(legacyDir, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: { ...context, checkpointPresentation: null }, archiveDirectory: join(runDir, 'archive', 'rollback') })
  }
  const paths = coverageManifest.checks.flatMap((c, i) => ['result.json', ...(kinds[i] === 'none' ? [] : ['check_journal.json'])].map(file => join(runDir, 'scenarios', c.unit_id, file)))
  const snapshots = (await Promise.all(['derived', 'archive'].map(name => historyFiles(join(runDir, name))))).flat()
  return { runDir, context, paths: [...paths, ...snapshots], scenarioResults: await Promise.all(coverageManifest.checks.map(c => readFile(join(runDir, 'scenarios', c.unit_id, 'result.json'), 'utf8').then(JSON.parse))) }
}
