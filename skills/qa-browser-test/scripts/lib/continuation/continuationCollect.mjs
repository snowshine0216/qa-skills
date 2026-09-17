import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { runsLayoutOf } from '../run-context/runInvalidation.mjs'
import { listInvalidationMarkerNames } from '../run-context/runInvalidationIo.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { hashPlanBytes } from '../test-plan/planReuseFingerprint.mjs'

const PENDING = join('continuation', 'pending')

async function readTextOrNull(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function collectEnvBuildIdentity(runDir) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (manifest && Object.hasOwn(manifest, 'env_build_identity')) return manifest.env_build_identity
  return readJson(join(runDir, 'context', 'environment.json'), null)
}

export async function readPendingContinuation(runDir) {
  const dir = join(runDir, PENDING)
  const manifest = await readJson(join(dir, 'test_objects_manifest.json'), null)
  if (manifest == null) return null
  return {
    manifest,
    manifestMd: await readTextOrNull(join(dir, 'test_objects_manifest.md')),
    decisions: await readJson(join(dir, 'test_objects_decisions.json'), null),
  }
}

export async function collectContinuationContext({ runDir, envs }) {
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  const planText = planBytes ? planBytes.toString('utf8') : ''
  const [task, run, scope, aggregate, manifest, pending, decisionsJson, coverageManifest, inventoryManifest, recordedEnv, markers] = await Promise.all([
    readJson(join(runDir, 'task.json'), null),
    readJson(join(runDir, 'run.json'), null),
    readJson(join(runDir, 'execution_scope.json'), null),
    readObjectsManifest(runDir),
    readJson(join(runDir, 'test_objects_manifest.json'), null),
    readPendingContinuation(runDir),
    readJson(join(runDir, 'test_objects_decisions.json'), null),
    readJson(join(runDir, 'coverage_execution_manifest.json'), null),
    readJson(join(runDir, 'context', 'inventory_reuse_manifest.json'), null),
    collectEnvBuildIdentity(runDir),
    listInvalidationMarkerNames(runDir),
  ])
  return {
    task,
    run,
    scope,
    aggregate,
    manifest,
    inventoryManifest,
    pending,
    decisionsJson,
    coverageManifest,
    scenarios: parseQaPlan(planText).scenarios,
    recorded: { planSha256: aggregate?.source_plan_sha256 ?? null, envIdentity: recordedEnv },
    current: { planSha256: hashPlanBytes(planBytes), envIdentity: envs ?? null },
    extraMarkerNames: markers,
    layout: runsLayoutOf(runDir),
    contractVersion: coverageManifest?.coverage_contract_version ?? null,
  }
}
