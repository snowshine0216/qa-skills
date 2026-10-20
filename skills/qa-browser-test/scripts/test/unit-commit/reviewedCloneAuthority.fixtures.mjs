import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { proseFixture, approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { cloneFixture, cloneResult } from '../object-provisioning/reviewedCloneOutcome.fixtures.mjs'
import { installObjectsManifest, readObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { freezeCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { mirrorObjectStatus } from '../../lib/unit-commit/commitObjectManifestSync.mjs'
import { assessCommitResult, checkComponentAwareResult } from '../../lib/unit-commit/commitResultValidation.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'

export async function approvedCloneRun(runDir, initialObjects = cloneFixture()) {
  await installObjectsManifest(runDir, initialObjects, { expectedFormat: 'missing' })
  const baseline = await readObjectsManifest(runDir)
  const context = { ...proseFixture(), objectsAggregate: baseline }
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'synthetic-clone-authority' }))
  await initializeProgressStore(runDir, context)
  await approveProseFixture(runDir, context, { run_id: 'synthetic-clone-authority', status: 'in_progress' })
  const args = { runDir, unitId: context.coverageManifest.execution_units[0].id, attempt: 1, generation: 1 }
  const authority = await freezeCheckpointAttemptAuthority(args)
  return { runDir, baseline, context, args, authority }
}

export async function mirrorClone(runDir, ids, attempt = 1) {
  return mirrorCloneResult(runDir, cloneResult(ids), attempt)
}

export async function mirrorCloneResult(runDir, result, attempt = 1) {
  const assessed = assessCommitResult(result, 'object'), validation = checkComponentAwareResult(result)
  if (!assessed.isValid || !validation.ok) throw new Error('Result failed the real creator gate')
  await withCommitLock(runDir, () => mirrorObjectStatus({ runDir, unitId: 'Scratch', result,
    objectStatus: validation.status, canonicalErrors: result.errors ?? [], attempt, hasComponents: assessed.hasComponents }))
  return readObjectsManifest(runDir)
}

export async function dispatchCloneScenario(f, attempt = 2) {
  const task = JSON.parse(await readFile(join(f.runDir, 'task.json')))
  const manifestPath = join(f.runDir, 'synthetic-dispatch.json')
  await writeFile(manifestPath, JSON.stringify({ requests: [{ generation: attempt,
    checkpoint_presentation_sha256: task.user_plan_approved_checkpoint_presentation_sha256,
    checkpoint_snapshot_sha256: task.user_plan_approved_snapshot_sha256,
    dispatch: { agentName: 'qa-scenario-executor', args: {}, env: { QA_BROWSER_UNIT_ID: f.args.unitId } },
  }] }))
  return markUnitDispatched({ runDir: f.runDir, kind: 'scenario', unitId: f.args.unitId,
    subagent: 'qa-scenario-executor', manifestPath, attempt })
}

async function filePaths(root, relative) {
  const entries = await readdir(join(root, relative), { withFileTypes: true })
  return (await Promise.all(entries.map((entry) => entry.isDirectory()
    ? filePaths(root, join(relative, entry.name)) : [join(relative, entry.name)]))).flat()
}

export async function frozenHistory(f) {
  const roots = ['reviews', 'derived', 'test_progress', 'scenarios']
  const paths = ['task.json', ...(await Promise.all(roots.map((dir) => filePaths(f.runDir, dir)))).flat()]
  return Object.fromEntries(await Promise.all(paths.map(async (path) => [path, sha256Bytes(await readFile(join(f.runDir, path)))])))
}

export async function existingHistory(runDir, before) {
  return Object.fromEntries(await Promise.all(Object.keys(before).map(async (path) => [path, sha256Bytes(await readFile(join(runDir, path)))])))
}
