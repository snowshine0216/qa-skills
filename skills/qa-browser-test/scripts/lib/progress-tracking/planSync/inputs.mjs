import { readCheckpointSidecar } from '../checkpointContext.mjs'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { legacyPlannerOutputFile } from '../progressRepository.mjs'
import { legacyObjectsManifestFile } from '../../object-provisioning/objectsRepository.mjs'
import { totalsFromUsageJson } from '../../run-reporting/usageRecord.mjs'
import { digest, reject } from './diagnostics.mjs'

export async function optionalBytes(path) {
  try { return await readFile(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
export const parseJson = (bytes) => bytes === null ? null : JSON.parse(bytes.toString('utf8'))

async function capturePath(runDir, path) {
  const info = await lstat(join(runDir, path)).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!info) return {}
  if (info.isSymbolicLink()) reject('SYNC_SYMLINK')
  if (info.isFile()) return { [path]: digest(await readFile(join(runDir, path))) }
  if (!info.isDirectory()) reject('SYNC_NONREGULAR_INPUT')
  const names = (await readdir(join(runDir, path))).sort()
  const children = await Promise.all(names.map((name) => capturePath(runDir, join(path, name))))
  return Object.assign({ [`${path}/`]: digest(JSON.stringify(names)) }, ...children)
}

export async function captureInputs(runDir) {
  const legacy = [legacyPlannerOutputFile(runDir), legacyObjectsManifestFile(runDir)].map((path) => relative(runDir, path))
  const names = ['test_progress', 'objects_to_create', ...legacy, 'context',
    'coverage_execution_manifest.json', 'coverage_policy.json', 'execution_scope.json', 'task.json', 'run.json',
    'events.jsonl', 'reviews', '.staging', 'spawn_manifest_review.json', 'user_approval_result.json',
    'spawn_manifest_user_approval.json', 'user_feedback_scope_result.json', 'spawn_manifest_user_feedback_scope.json']
  return Object.assign({}, ...await Promise.all(names.map((path) => capturePath(runDir, path))))
}

export async function assertPreparationRun(runDir) {
  if (await optionalBytes(join(runDir, 'sync_plan_recovery.json'))) reject('SYNC_RECOVERY_REQUIRED')
  if (await optionalBytes(legacyPlannerOutputFile(runDir))) reject('SYNC_LAYOUT_UNSUPPORTED')
  const task = parseJson(await optionalBytes(join(runDir, 'task.json')))
  if (!task) reject('SYNC_TASK_MISSING')
  const blocked = ['object_creation', 'execution', 'knowledge_save', 'final_report']
  if (blocked.some((key) => ![undefined, 'pending'].includes(task.stages?.[key]?.status))
    || task.scenarios?.some((scenario) => !['pending', 'out_of_scope'].includes(scenario.status))) reject('SYNC_EXECUTION_STARTED')
  if (Object.values(task.stages ?? {}).some((stage) => stage.status === 'in_progress')) reject('SYNC_IN_FLIGHT')
  const entries = await readdir(runDir)
  if (entries.some((name) => /^(?:scenario_result_|spawn_manifest_(?:exec|scenario|object))/.test(name))) reject('SYNC_EXECUTION_STARTED')
  const events = (await optionalBytes(join(runDir, 'events.jsonl')))?.toString('utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) ?? []
  if (events.some((event) => ['scenario_start', 'object_start'].includes(event.kind)
    || event.kind === 'stage_start' && blocked.includes(event.stage))) reject('SYNC_EXECUTION_STARTED')
  return task
}

function validUsage(bytes) {
  const value = parseJson(bytes)
  if (!value || Array.isArray(value) || typeof value !== 'object') return false
  const numeric = ['input_tokens', 'output_tokens', 'total_tokens', 'cache_read_tokens', 'cache_creation_tokens', 'duration_ms', 'tool_uses', 'usd_estimate']
  if (!numeric.some((key) => typeof value[key] === 'number')) return false
  if (numeric.some((key) => value[key] !== undefined && (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0))) return false
  return Object.entries(totalsFromUsageJson(value)).every(([key, val]) => key === 'tokens_source' || Number.isFinite(val) && val >= 0)
}

export async function readCanonicalInputs(runDir, manifest) {
  const descriptorBytes = await readFile(join(runDir, 'test_progress/manifest.json'))
  const descriptor = parseJson(descriptorBytes)
  const expectedEntries = descriptor.checkpoint_presentation ? ['checkpoints.json', 'header.md', 'manifest.json', 'shards'] : ['header.md', 'manifest.json', 'shards']
  if (JSON.stringify((await readdir(join(runDir, 'test_progress'))).sort()) !== JSON.stringify(expectedEntries)) reject('SYNC_UNKNOWN_STRUCTURAL_FILE')
  const checkpointPresentation = await readCheckpointSidecar(join(runDir, 'test_progress'), descriptor.checkpoint_presentation)
  const checkpointBytes = checkpointPresentation ? await readFile(join(runDir, 'test_progress/checkpoints.json')) : null
  const shards = descriptor.shards
  if (!Array.isArray(shards) || shards.some((s) => !/^[a-z0-9-]+$/.test(s.id) || s.file !== `${s.id}.md`)) reject('SYNC_DESCRIPTOR_INVALID')
  const allowed = shards.map((s) => s.file)
  // Recognize only the historical shard-local accounting path for explicit sync archival.
  // New runtime writes use the run-root path and must not grant that path canonical status.
  const sidecars = shards.map((shard) => join('test_progress/shards', `test-plan-shard-${shard.id}.usage.json`))
  const extras = (await readdir(join(runDir, 'test_progress/shards'))).filter((name) => !allowed.includes(name))
  for (const name of extras) {
    const path = join('test_progress/shards', name)
    if (!sidecars.includes(path)) reject('SYNC_UNKNOWN_STRUCTURAL_FILE')
    const info = await lstat(join(runDir, path))
    if (!info.isFile() || info.isSymbolicLink() || !validUsage(await readFile(join(runDir, path)))) reject('SYNC_USAGE_INVALID')
  }
  const ids = shards.flatMap((s) => s.unit_ids)
  const expected = manifest.execution_units.filter((unit) => unit.kind === 'browser').map((unit) => unit.id)
  if (JSON.stringify(descriptor.unit_order) !== JSON.stringify(expected) || new Set(ids).size !== expected.length) reject('SYNC_DESCRIPTOR_INVALID')
  return { descriptor, descriptorBytes, checkpointPresentation, checkpointBytes, sidecars: extras.map((name) => join('test_progress/shards', name)),
    headerBytes: await readFile(join(runDir, 'test_progress/header.md')) }
}
