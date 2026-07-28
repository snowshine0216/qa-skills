// skills/qa-browser-test/scripts/lib/object-provisioning/dependencyClassificationStage.mjs
// Slice 4 (Task 9) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the dependency_classification stage driver,
// runDependencyClassification.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { saveState, beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { appendSpawnEvent, appendAgentCompleteEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { buildAuditReport } from './auditReportBuilder.mjs'
import { readObjectsManifest } from './objectsManifest.mjs'
import { promoteClassifierOutput, classifierStagingOutputPath } from './classifierPromotion.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildDepClassifierManifest } from './depClassifierBuilder.mjs'
import { buildStage2SeedAwarePrompt, assertSeedEntriesPreserved } from './seedAwarePrompt.mjs'

export async function runDependencyClassification(state, opts) {
  const { task, run } = state
  if (task.stages.dependency_classification?.status === 'completed') return state

  // Read spawn events once — used for retry guard and attempt numbering below.
  const dcSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'dependency_classification').length

  // Resume check: if stage is in_progress and the objects manifest exists, mark completed
  if (task.stages.dependency_classification?.status === 'in_progress') {
    // Task 8 (run-dir-sharding, Increment 2 activation): the qa-dep-classifier subagent
    // now writes its raw output to a staging file, never to objects_to_create/ directly
    // (see depClassifierBuilder.mjs). Promote it into the canonical store BEFORE reading —
    // installObjectsManifest is idempotent for an identical re-promotion (e.g. a crash
    // between a prior promotion succeeding and its staging cleanup), so a legitimate
    // resume never needs updateObjectsManifest here; a genuinely conflicting staged
    // aggregate throws and leaves the staging file for diagnosis, same as any other
    // hard failure in this stage.
    const stagingPath = classifierStagingOutputPath(opts.runDir)
    if (existsSync(stagingPath)) {
      await promoteClassifierOutput(opts.runDir, stagingPath)
    }
    const output = await readObjectsManifest(opts.runDir)
    if (output) {
      // Phase 4c (B2 / item 3): pairs with the `spawn` event recorded at dispatch to
      // bracket qa-dep-classifier's real working window — this stage's own start/end
      // span resume-to-resume wall clock and include operator idle by construction
      // (finishStageWithEvent's `end` fires below only once seed preservation is also
      // confirmed). `dcSpawnCount` is this attempt's number: it was computed above from
      // events already on disk, before this invocation appended anything new.
      await appendAgentCompleteEvent(opts.runDir, {
        stage: 'dependency_classification', attempt: dcSpawnCount, timestamp: nowIso(),
      })
      // When a seed was used, verify the subagent kept every seed entry.
      const seedNormalizedPath = join(opts.runDir, 'objects_to_create.seed.normalized.json')
      let seedPreserved = true
      if (existsSync(seedNormalizedPath)) {
        const seed = await readJson(seedNormalizedPath, null)
        try {
          assertSeedEntriesPreserved(seed, output)
        } catch (err) {
          seedPreserved = false
          if (dcSpawnCount >= MAX_SPAWN_ATTEMPTS) {
            const msg = `dependency_classification: ${err.message} after ${dcSpawnCount} spawn attempts`
            await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg, 'Subagent dropped seed entries.'))
            throw new Error(msg)
          }
          await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
            `dependency_classification: ${err.message} on attempt ${dcSpawnCount}`,
            `Re-emitting spawn manifest (attempt ${dcSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
          ))
        }
      }
      if (seedPreserved) {
        // Write deterministic audit report sidecar when a seed was used
        if (existsSync(seedNormalizedPath)) {
          const seedForReport = await readJson(seedNormalizedPath, null)
          const report = buildAuditReport(seedForReport, output, task.run_id || 'UNKNOWN')
          if (report) {
            await writeFile(join(opts.runDir, 'objects_audit_report.md'), report, 'utf8')
          }
        }
        const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'dependency_classification', { runDir: opts.runDir })
        return { ...state, task: completedTask, run: completedRun }
      }
      // Seed entries were dropped — fall through to re-emit a fresh spawn manifest.
      // The re-dispatched classifier overwrites the manifest on completion; the resume
      // check above re-validates from scratch on every entry, so leaving the
      // known-bad manifest in place until then is safe (the stage never completes
      // with it — every path through `seedPreserved === false` re-emits below).
    }

    // Output missing after prior spawn — check retry limit
    if (dcSpawnCount >= MAX_SPAWN_ATTEMPTS) {
      const msg = `dependency_classification stage failed after ${dcSpawnCount} spawn attempts. Missing: objects_to_create.json`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `dependency_classification output missing after spawn attempt ${dcSpawnCount}. Missing: objects_to_create.json`,
      `Re-emitting spawn manifest (attempt ${dcSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read the envs structure written in Stage 1 so the classifier knows which roles are configured
  const envInfoForDep = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'dependency_classification' })

  // Task 8: create the staging directory ahead of dispatch so the prompt's "the directory
  // already exists; do not create it" instruction (depClassifierBuilder.mjs) holds true —
  // the classifier only ever writes its output file, never a directory.
  await mkdir(dirname(classifierStagingOutputPath(opts.runDir)), { recursive: true })

  // Build and write spawn manifest
  const prompt = await buildStage2SeedAwarePrompt({
    qaPlanText, issueKey: task.run_id, runDir: opts.runDir,
    strategyTestRunDir, envInfo: envInfoForDep,
  })
  const manifest = buildDepClassifierManifest(opts.runDir, prompt)

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'dependency_classification:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
  }))

  const manifestPath = join(opts.runDir, 'spawn_manifest_dep_classifier.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'dependency_classification', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'dependency_classification', subagent: 'qa-dep-classifier',
    attempt: dcSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
