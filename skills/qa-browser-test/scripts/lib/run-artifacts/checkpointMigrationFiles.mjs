import { lstat, mkdir, readFile, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { legacyObjectsManifestFile } from '../object-provisioning/objectsRepository.mjs'

export async function safePath(path, { missing = false } = {}) {
  if (typeof path !== 'string' || path.split(/[\\/]/).includes('..')) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  const absolute = resolve(path)
  let current = parse(absolute).root
  for (const part of absolute.slice(current.length).split(sep).filter(Boolean)) {
    current = join(current, part)
    const stat = await lstat(current).catch((error) => { if (error.code === 'ENOENT' && missing) return null; throw error })
    if (!stat) continue
    if (stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  }
  return missing ? absolute : realpath(absolute)
}

export function childPath(directory, name) {
  if (typeof name !== 'string' || !name || isAbsolute(name) || name.split(/[\\/]/).some((part) => !part || part === '.' || part === '..')) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  const path = resolve(directory, name)
  if (relative(directory, path).startsWith('..')) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  return path
}

export async function readMigrationJson(path, code = 'CHECKPOINT_REVIEW_REQUIRED') {
  try { return JSON.parse(await readFile(await safePath(path), 'utf8')) } catch (error) {
    if (error.code === 'CHECKPOINT_MIGRATION_PATH_INVALID') throw error
    throw checkpointError(code)
  }
}

async function capturePath(root, name) {
  const path = join(root, name)
  const stat = await lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!stat) return { [name]: null }
  if (stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  if (stat.isFile()) return { [name]: sha256Bytes(await readFile(path)) }
  if (!stat.isDirectory()) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  const names = (await readdir(path)).sort()
  return Object.assign({ [`${name}/`]: sha256Bytes(canonicalLeanJson(names)) }, ...await Promise.all(names.map((entry) => capturePath(root, `${name}/${entry}`))))
}

// Exact byte fences for canonical inputs, execution history, evidence and authority.
// Opaque strategy-test workspaces and logs are not migration inputs or copied outputs.
export async function captureMigrationInputs(runDir) {
  const names = ['context', 'coverage_execution_manifest.json', 'execution_scope.json', 'coverage_policy.json',
    'test_progress', '.staging', 'task.json', 'run.json', 'events.jsonl', 'scenarios', 'objects', 'screenshots', 'reports',
    'derived', 'objects_to_create', basename(legacyObjectsManifestFile(runDir)), 'reviews', 'dispatch', 'lane_auth_inflight.json',
    'lane_auth.json', 'sync_plan_recovery.json', 'checkpoint_generation_recovery.json',
    'spawn_manifest_review.json', 'spawn_manifest_user_approval.json', 'user_approval_result.json', 'review_result.json']
  return Object.assign({}, ...await Promise.all(names.map((name) => capturePath(runDir, name))))
}

export async function reserveMigrationOutput(runDir, output) {
  const destination = await safePath(output, { missing: true })
  if (dirname(destination) !== dirname(runDir) || basename(destination) === basename(runDir)) throw checkpointError('CHECKPOINT_MIGRATION_PATH_INVALID')
  await mkdir(destination).catch((error) => {
    if (error.code === 'EEXIST') throw checkpointError('CHECKPOINT_MIGRATION_OUTPUT_OCCUPIED')
    throw error
  })
  return destination
}

export const migrationInputsEqual = (a, b) => canonicalLeanJson(a) === canonicalLeanJson(b)
